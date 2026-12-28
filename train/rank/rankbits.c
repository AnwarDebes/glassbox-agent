/* Learning to rank with a Tsetlin machine on bit-sliced pages (needs AVX-512BW): rb_fit trains, rb_refit fits the votes, rb_grow finds clauses by gradient.
 *
 * A page is cut into blocks of NW * 64 controls (NW = 8 for scoring whole pages, NW = 2 for training on at most 128 controls of a
 * page). For every block and fact there is one plane (bit r = the fact holds for control r), so a clause is evaluated for the whole
 * block at once by AND-ing the planes of its literals, the rarest first, and stops when no control is left. The states of a
 * clause are 2 x 64 x FW bytes (the facts, then the negated facts; included when >= 128): feedback is 2 FW registers wide, the include
 * mask is the sign bit of every byte. FW = 4: up to 256 facts, FW = 8: up to 512.
 *
 *   for w in 2 8; do gcc -O3 -march=native -DNW=$w -DFW=4 -shared -static -o rb${w}_4.dll rankbits.c; done   (and with 8 for FW; Linux: -fPIC, .so)
 */
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <immintrin.h>
#ifdef _WIN32
#define API __declspec(dllexport)
#else
#define API
#endif
#ifndef NW
#define NW 8
#endif
#ifndef FW
#define FW 4          /* 64-bit words for the facts of one control */
#endif
#define NR (NW * 64)
#define NF (FW * 64)  /* literal j < NF: fact j; NF + j: not fact j */
#define IW (2 * FW)   /* words of an include mask */
#define SB (IW * 64)  /* bytes of the states of a clause */
#define POOLW (1 << 15)
#define MAXLF 8
#define ML 64      /* most literals of one clause in a list */
typedef uint64_t vw __attribute__((vector_size(NW * 8)));
static inline int any(const vw *x) { uint64_t o = 0; for (int i = 0; i < NW; i++) o |= (*x)[i]; return o != 0; }
static inline uint64_t rnd(uint64_t *s) { uint64_t x = *s; x ^= x << 13; x ^= x >> 7; x ^= x << 17; return *s = x; }
static inline double uni(uint64_t *s) { return (rnd(s) >> 11) * (1.0 / 9007199254740992.0); }

typedef struct { int F, np; int64_t *a; int32_t *m; uint64_t *bits; int64_t *bo; uint64_t *pl, *ok; uint64_t valid[FW]; } data;

/* bits: n x FW words, facts sorted from the rarest to the most frequent; skip: rows that are no wrong answer. Everything is copied. */
API data *rb_data(const uint64_t *bits, const uint8_t *skip, const int64_t *a, const int32_t *m, int np, int64_t n, int F) {
    data *d = calloc(1, sizeof *d); d->F = F; d->np = np; d->a = malloc(8 * np); memcpy(d->a, a, 8 * np); d->m = malloc(4 * np); memcpy(d->m, m, 4 * np); d->bits = malloc(8 * FW * n); memcpy(d->bits, bits, 8 * FW * n);
    d->bo = malloc(8 * (np + 1)); int64_t nb = 0; for (int p = 0; p < np; p++) { d->bo[p] = nb; nb += (m[p] + NR - 1) / NR; } d->bo[np] = nb;
    const size_t sz = (size_t)nb * F * NW * 8; d->pl = _mm_malloc(sz, 64); d->ok = _mm_malloc((size_t)nb * NW * 8, 64); memset(d->pl, 0, sz); memset(d->ok, 0, (size_t)nb * NW * 8);
    for (int i = 0; i < FW; i++) { const int k = F - 64 * i; d->valid[i] = k >= 64 ? ~0ULL : k > 0 ? (1ULL << k) - 1 : 0; }
    for (int p = 0; p < np; p++) for (int r = 0; r < m[p]; r++) {
        const int64_t row = a[p] + r, b = d->bo[p] + r / NR; const uint64_t bit = 1ULL << (r & 63); const int wd = (r % NR) >> 6;
        for (int i = 0; i < FW; i++) for (uint64_t x = bits[row * FW + i]; x; x &= x - 1) d->pl[((size_t)b * F + i * 64 + _tzcnt_u64(x)) * NW + wd] |= bit;
        if (!skip[row]) d->ok[b * NW + wd] |= bit;
    }
    return d;
}
API void rb_free(data *d) { free(d->a); free(d->m); free(d->bits); free(d->bo); _mm_free(d->pl); _mm_free(d->ok); free(d); }

typedef struct { int C, cap, neg, lf, wmin; uint8_t *state; int32_t *w; uint64_t *inc, *allow; int16_t *lits; int *cnt; uint64_t rs, *pool; } tm;

/* literals of a clause, those that are rarely true first: facts from the rarest on, then negated facts from the most frequent on */
static int listing(const uint64_t *inc, int16_t *l) {
    int n = 0;
    for (int i = 0; i < FW; i++) for (uint64_t x = inc[i]; x && n < ML; x &= x - 1) l[n++] = (int16_t)(i * 64 + _tzcnt_u64(x));
    for (int i = FW - 1; i >= 0; i--) for (uint64_t x = inc[FW + i]; x && n < ML; ) { const int b = 63 - (int)_lzcnt_u64(x); l[n++] = (int16_t)(NF + i * 64 + b); x &= ~(1ULL << b); }
    return n;
}
/* out[k] = controls with at most k misses (k < lf); returns 0 when nobody is left */
static inline int fire(const uint64_t *pl, const int16_t *l, int n, int lf, vw *out) {
    const vw all = ~(vw){0};
    if (lf <= 1) { vw acc = all; for (int t = 0; t < n; t++) { const vw p = *(const vw *)(pl + (size_t)(l[t] & (NF - 1)) * NW); acc &= l[t] < NF ? p : ~p; if (!any(&acc)) return 0; } out[0] = acc; return 1; }
    for (int k = 0; k < lf; k++) out[k] = all;
    for (int t = 0; t < n; t++) { vw hit = *(const vw *)(pl + (size_t)(l[t] & (NF - 1)) * NW); if (l[t] >= NF) hit = ~hit; for (int k = lf - 1; k > 0; k--) out[k] = (out[k] & hit) | out[k - 1]; out[0] &= hit; if (!any(&out[lf - 1])) return 0; }
    return 1;
}
static inline int strength(int lf, int n) { return lf <= 1 ? 1 : n < lf ? (n > 0 ? n : 1) : lf; }
static inline void add_votes(int32_t *v, const uint64_t *acc, int32_t w) { const __m512i wz = _mm512_set1_epi32(w);
    for (int i = 0; i < NW; i++) { uint64_t x = acc[i]; if (!x) continue; int32_t *q = v + 64 * i;
        if (_mm_popcnt_u64(x) <= 5) { for (; x; x &= x - 1) q[_tzcnt_u64(x)] += w; }
        else for (int k = 0; k < 4; k++, x >>= 16) { const __mmask16 mk = (__mmask16)x; if (mk) _mm512_storeu_si512(q + 16 * k, _mm512_mask_add_epi32(_mm512_loadu_si512(q + 16 * k), mk, _mm512_loadu_si512(q + 16 * k), wz)); } } }

static void page_votes(const data *d, const tm *t, int p, int32_t *v) {
    const int64_t b0 = d->bo[p], b1 = d->bo[p + 1]; vw o[MAXLF];
    for (int64_t b = b0; b < b1; b++) { const uint64_t *pl = d->pl + (size_t)b * d->F * NW; int32_t *vb = v + NR * (b - b0);
        for (int c = 0; c < t->C; c++) { if (!t->w[c]) continue; const int lf = strength(t->lf, t->cnt[c]); if (!fire(pl, t->lits + (size_t)c * ML, t->cnt[c], lf, o)) continue;
            const int32_t w = (c & 1) ? -t->w[c] : t->w[c]; for (int k = 0; k < lf; k++) add_votes(vb, (const uint64_t *)&o[k], w); } }
}
static void teach(tm *t, const uint64_t *valid, const uint64_t *x, int used, uint32_t pthr) {
    const __m512i one = _mm512_set1_epi8(1), n127 = _mm512_set1_epi8(127); _Alignas(64) uint64_t L[IW], ni[IW];
    for (int i = 0; i < FW; i++) { L[i] = x[i]; L[FW + i] = ~x[i] & valid[i]; }
    for (int c = 0; c < t->C; c++) {
        if ((uint32_t)(rnd(&t->rs) >> 32) >= pthr) continue;
        uint64_t *inc = t->inc + (size_t)c * IW; int vote, k = 0; uint64_t miss = 0;
        if (t->lf <= 1) { for (int i = 0; i < IW; i++) miss |= inc[i] & ~L[i]; vote = !miss; }
        else { for (int i = 0; i < IW; i++) k += (int)_mm_popcnt_u64(inc[i] & ~L[i]); vote = k < strength(t->lf, t->cnt[c]); }
        const int type1 = used ? !(c & 1) : (c & 1); if (!type1 && !vote) continue;
        uint8_t *sc = t->state + (size_t)c * SB; const int full = t->cap > 0 && t->cnt[c] >= t->cap; const uint64_t *R = t->pool + (rnd(&t->rs) % POOLW), *A = t->allow + (size_t)c * IW; int n = 0;
        for (int q = 0; q < IW; q++) {
            const uint64_t V = valid[q & (FW - 1)], l = L[q]; __m512i S = _mm512_load_si512(sc + 64 * q); uint64_t up = 0, down = 0;
            if (type1) { down = (vote ? ~l : ~0ULL) & V & R[q]; if (vote) { up = l; if (q >= FW && t->neg == 1) up &= (uint64_t)_mm512_movepi8_mask(S); if (q >= FW && t->neg == 2) up = 0; } }
            else { up = ~l & V; if (q >= FW && t->neg == 2) up = 0; }
            up &= A[q]; if (full && up) up &= ~(uint64_t)_mm512_cmpeq_epi8_mask(S, n127);
            S = _mm512_mask_adds_epu8(S, up, S, one); S = _mm512_mask_subs_epu8(S, down, S, one); _mm512_store_si512(sc + 64 * q, S); ni[q] = (uint64_t)_mm512_movepi8_mask(S); n += (int)_mm_popcnt_u64(ni[q]);
        }
        if (vote) { if (type1) t->w[c]++; else if (t->w[c] > t->wmin) t->w[c]--; }
        if (t->cap > 0 && n > t->cap) {   /* over the budget: literals that came in just now go back, from a random place on */
            const int start = (int)(rnd(&t->rs) & (IW - 1)), s2 = (int)(rnd(&t->rs) & 63);
            for (int k = 0; k <= IW && n > t->cap; k++) { const int q = (start + k) & (IW - 1); uint64_t e = ni[q] & (uint64_t)_mm512_cmpeq_epi8_mask(_mm512_load_si512(sc + 64 * q), _mm512_set1_epi8((char)128)); if (k == 0) e &= ~0ULL << s2;
                for (; e && n > t->cap; e &= e - 1, n--) { const int b = (int)_tzcnt_u64(e); sc[64 * q + b] = 127; ni[q] &= ~(1ULL << b); } }
        }
        if (memcmp(ni, inc, 8 * IW)) { memcpy(inc, ni, 8 * IW); t->cnt[c] = listing(inc, t->lits + (size_t)c * ML); }
    }
}
/* mode 0: the best of `tries` random others and the gate (T - d) / 2T, as tm_fit_rank does
 * mode 1: softmax over the page: gate 1 - p(used), the other one is drawn with its own probability (temperature tau)
 * mode 2: gate as in 1, the other one is the best of the page
 * base: scores that are added to the votes (a machine that learns what an earlier one gets wrong), or NULL
 * keep: share of the facts each clause may use (drawn once per clause)                                          */
API void rb_fit(const data *d, uint8_t *state, int32_t *w, int C, const int32_t *ex, int ne, int T, double tau, double s, int cap, int neg, int lf, int wmin, int mode, int tries, double gain, double keep, const int32_t *base, int epochs, uint64_t seed, double *log_) {
    tm t = {C, cap, neg, lf, wmin, state, w}; t.rs = seed * 0x9E3779B97F4A7C15ULL + 88172645463325252ULL; for (int i = 0; i < 8; i++) rnd(&t.rs);
    t.inc = _mm_malloc((size_t)C * 8 * IW, 64); t.allow = _mm_malloc((size_t)C * 8 * IW, 64); t.lits = malloc((size_t)C * ML * 2); t.cnt = malloc(sizeof(int) * C); t.pool = malloc(8 * (POOLW + IW));
    uint64_t ks = (seed / 1000) * 0x9E3779B97F4A7C15ULL + 77; for (int i = 0; i < 8; i++) rnd(&ks);
    for (int c = 0; c < C; c++) for (int q = 0; q < FW; q++) { uint64_t x = 0; for (int b = 0; b < 64; b++) x |= (uint64_t)(keep >= 1 || uni(&ks) < keep) << b; t.allow[c * IW + q] = t.allow[c * IW + FW + q] = x; }
    const uint32_t thr = (uint32_t)(4294967295.0 / s); for (int i = 0; i < POOLW + IW; i++) { uint64_t x = 0; for (int b = 0; b < 64; b++) x |= (uint64_t)((uint32_t)(rnd(&t.rs) >> 32) < thr) << b; t.pool[i] = x; }
    for (int c = 0; c < C; c++) { for (int q = 0; q < IW; q++) t.inc[c * IW + q] = (uint64_t)_mm512_movepi8_mask(_mm512_load_si512(state + (size_t)c * SB + 64 * q)); t.cnt[c] = listing(t.inc + c * IW, t.lits + (size_t)c * ML); }
    int64_t big = 0; for (int p = 0; p < d->np; p++) if (d->bo[p + 1] - d->bo[p] > big) big = d->bo[p + 1] - d->bo[p];
    int32_t *v = _mm_malloc(sizeof(int32_t) * NR * big, 64); int *ord = malloc(sizeof(int) * ne); for (int i = 0; i < ne; i++) ord[i] = i;
    const int D = (int)(30 * tau) + 1; float *tab = malloc(sizeof(float) * D); for (int i = 0; i < D; i++) tab[i] = (float)exp(-i / tau);
    for (int e = 0; e < epochs; e++) {
        double hit = 0, gate = 0;
        for (int i = ne - 1; i > 0; i--) { const int j = (int)(rnd(&t.rs) % (uint64_t)(i + 1)), q = ord[i]; ord[i] = ord[j]; ord[j] = q; }
        for (int it = 0; it < ne; it++) {
            const int p = ex[ord[it] * 2], u = ex[ord[it] * 2 + 1], m = d->m[p]; const uint64_t *ok = d->ok + d->bo[p] * NW; const int nw = (int)(d->bo[p + 1] - d->bo[p]) * NW;
            memset(v, 0, sizeof(int32_t) * 64 * nw); if (base) memcpy(v, base + d->a[p], sizeof(int32_t) * m); page_votes(d, &t, p, v); const int32_t vu = v[u]; int best = -1; double pg;
            int32_t vm = INT32_MIN; int seen = 0, at = -1;
            for (int i = 0; i < nw; i++) for (uint64_t x = ok[i]; x; x &= x - 1) { const int j = i * 64 + (int)_tzcnt_u64(x); if (v[j] > vm) { vm = v[j]; at = j; seen = 1; } else if (v[j] == vm) { seen++; if (rnd(&t.rs) % (uint64_t)seen == 0) at = j; } }
            if (at < 0) continue;
            hit += vu > vm;
            if (mode == 0) {
                for (int k = 0; k < tries; k++) { const int j = (int)(rnd(&t.rs) % (uint64_t)m); if (!(ok[j >> 6] >> (j & 63) & 1)) continue; if (best < 0 || v[j] > v[best]) best = j; }
                if (best < 0) continue;
                long q = (long)vu - v[best]; if (q > T) q = T; if (q < -T) q = -T; pg = (T - q) / (2.0 * T);
            } else {
                const int32_t top = vu > vm ? vu : vm; double sum = 0; const int du = top - vu; const double eu = du < D ? tab[du] : 0;
                for (int i = 0; i < nw; i++) for (uint64_t x = ok[i]; x; x &= x - 1) { const int q = top - v[i * 64 + _tzcnt_u64(x)]; if (q < D) sum += tab[q]; }
                pg = sum / (sum + eu);
                if (mode == 2) best = at; else { double r = uni(&t.rs) * sum; best = at; for (int i = 0; i < nw && r > 0; i++) for (uint64_t x = ok[i]; x; x &= x - 1) { const int j = i * 64 + (int)_tzcnt_u64(x), q = top - v[j]; if (q < D) { r -= tab[q]; if (r <= 0) { best = j; break; } } } }
            }
            pg *= gain; if (pg > 1) pg = 1; gate += pg; const uint32_t pthr = (uint32_t)(pg * 4294967295.0);
            teach(&t, d->valid, d->bits + (d->a[p] + u) * FW, 1, pthr); teach(&t, d->valid, d->bits + (d->a[p] + best) * FW, 0, pthr);
        }
        if (log_) { log_[2 * e] = hit / ne; log_[2 * e + 1] = gate / ne; }
    }
    _mm_free(t.inc); _mm_free(t.allow); free(t.lits); free(t.cnt); free(t.pool); _mm_free(v); free(ord); free(tab);
}
/* include masks (C x IW words) of a state */
API void rb_masks(const uint8_t *state, int C, uint64_t *inc) { for (int c = 0; c < C; c++) for (int q = 0; q < IW; q++) inc[c * IW + q] = (uint64_t)_mm512_movepi8_mask(_mm512_loadu_si512(state + (size_t)c * SB + 64 * q)); }

typedef struct { int32_t c, b; } hitrec;
static inline void addf(float *z, const uint64_t *acc, float w) { const __m512 wz = _mm512_set1_ps(w);
    for (int i = 0; i < NW; i++) { uint64_t x = acc[i]; if (!x) continue; float *q = z + 64 * i; if (_mm_popcnt_u64(x) <= 5) { for (; x; x &= x - 1) q[_tzcnt_u64(x)] += w; } else for (int k = 0; k < 4; k++, x >>= 16) { const __mmask16 mk = (__mmask16)x; if (mk) _mm512_storeu_ps(q + 16 * k, _mm512_mask_add_ps(_mm512_loadu_ps(q + 16 * k), mk, _mm512_loadu_ps(q + 16 * k), wz)); } } }
static inline float sumf(const float *z, const uint64_t *acc) { float s = 0;
    for (int i = 0; i < NW; i++) { uint64_t x = acc[i]; if (!x) continue; const float *q = z + 64 * i; if (_mm_popcnt_u64(x) <= 5) { for (; x; x &= x - 1) s += q[_tzcnt_u64(x)]; } else for (int k = 0; k < 4; k++, x >>= 16) { const __mmask16 mk = (__mmask16)x; if (mk) s += _mm512_mask_reduce_add_ps(mk, _mm512_loadu_ps(q + 16 * k)); } } return s; }

/* scores of all rows of the pages in list: clauses given by their include masks, float weights, votes = lfs[c] - misses */
API void rb_scores(const data *d, const uint64_t *inc, const int32_t *lfs, const float *w, int C, const int32_t *list, int nl, float *out) {
    int16_t *l = malloc((size_t)C * ML * 2); int *n = malloc(sizeof(int) * C); for (int c = 0; c < C; c++) n[c] = listing(inc + c * IW, l + (size_t)c * ML); float z[NR]; vw o[MAXLF];
    for (int i = 0; i < nl; i++) { const int p = list[i]; for (int64_t b = d->bo[p]; b < d->bo[p + 1]; b++) { memset(z, 0, sizeof z); const uint64_t *pl = d->pl + (size_t)b * d->F * NW;
        for (int c = 0; c < C; c++) { if (!w[c] || !n[c]) continue; const int lf = strength(lfs[c], n[c]); if (fire(pl, l + (size_t)c * ML, n[c], lf, o)) for (int k = 0; k < lf; k++) addf(z, (const uint64_t *)&o[k], w[c]); }
        const int r0 = (int)(b - d->bo[p]) * NR; for (int r = 0; r < NR && r0 + r < d->m[p]; r++) out[d->a[p] + r0 + r] = z[r]; } }
    free(l); free(n);
}
/* for every clause: rows and pages on which it holds, counted over the used and the valid rows */
API void rb_support(const data *d, const uint64_t *inc, const int32_t *lfs, int C, int64_t *rows, int64_t *pages) {
    int16_t *l = malloc((size_t)C * ML * 2); int *n = malloc(sizeof(int) * C); for (int c = 0; c < C; c++) { n[c] = listing(inc + c * IW, l + (size_t)c * ML); rows[c] = pages[c] = 0; } vw o[MAXLF];
    for (int p = 0; p < d->np; p++) for (int c = 0; c < C; c++) { int64_t k = 0; if (!n[c]) continue; const int lf = strength(lfs[c], n[c]);
        for (int64_t b = d->bo[p]; b < d->bo[p + 1]; b++) if (fire(d->pl + (size_t)b * d->F * NW, l + (size_t)c * ML, n[c], lf, o)) { const int left = d->m[p] - (int)(b - d->bo[p]) * NR; const uint64_t *q = (const uint64_t *)&o[lf - 1]; for (int i = 0; i < NW; i++) { const int m = left - 64 * i; if (m > 0) k += _mm_popcnt_u64(q[i] & (m >= 64 ? ~0ULL : (1ULL << m) - 1)); } }
        rows[c] += k; pages[c] += k > 0; }
    free(l); free(n);
}
static double g_eps = 1e-6;   /* Adam's epsilon: at 1e-6 a clause that holds on ten rows moves as fast as one that holds everywhere; at 3e-3 and more it has to earn it */
API void rb_eps(double e) { g_eps = e; }
/* weights of given clauses fitted on whole pages: softmax over the used control and all valid others, Adam, L2, L1 (proximal), clause dropout;
 * the result is the mean of the weights over the last half of the steps; soft, lam: a teacher's scores (>= 0) per row and their share in the target */
API double rb_refit(const data *d, const uint64_t *inc, const int32_t *lfs, float *w, int C, const int32_t *ex, int ne, int epochs, int batch, double lr, double l2, double l1, double drop, uint64_t seed, const float *soft, double lam) {
    int16_t *l = malloc((size_t)C * ML * 2); int *n = malloc(sizeof(int) * C); for (int c = 0; c < C; c++) n[c] = listing(inc + c * IW, l + (size_t)c * ML);
    float *g = calloc(C, 4), *m1 = calloc(C, 4), *m2 = calloc(C, 4), *on = malloc(sizeof(float) * C); double *av = calloc(C, 8); int64_t big = 0; for (int p = 0; p < d->np; p++) if (d->bo[p + 1] - d->bo[p] > big) big = d->bo[p + 1] - d->bo[p];
    float *z = _mm_malloc(4 * NR * big, 64); size_t capn = (size_t)C * 4 + 64, nh; hitrec *h = malloc(sizeof(hitrec) * capn); vw *hb = _mm_malloc(sizeof(vw) * capn, 64); uint64_t rs = seed * 0x9E3779B97F4A7C15ULL + 1234567; for (int i = 0; i < 8; i++) rnd(&rs);
    int *ord = malloc(sizeof(int) * ne); for (int i = 0; i < ne; i++) ord[i] = i; const int steps = epochs * ((ne + batch - 1) / batch); int step = 0, na = 0; double last = 0; vw o[MAXLF];
    for (int e = 0; e < epochs; e++) { double L = 0;
        for (int i = ne - 1; i > 0; i--) { const int j = (int)(rnd(&rs) % (uint64_t)(i + 1)), q = ord[i]; ord[i] = ord[j]; ord[j] = q; }
        for (int s0 = 0; s0 < ne; s0 += batch) { const int s1 = s0 + batch < ne ? s0 + batch : ne; memset(g, 0, sizeof(float) * C);
            for (int c = 0; c < C; c++) on[c] = drop > 0 ? (uni(&rs) < drop ? 0.f : (float)(1 / (1 - drop))) : 1.f;
            for (int it = s0; it < s1; it++) { const int p = ex[ord[it] * 2], u = ex[ord[it] * 2 + 1]; const int64_t b0 = d->bo[p], b1 = d->bo[p + 1]; const uint64_t *ok = d->ok + b0 * NW; const int nr = (int)(b1 - b0) * NR; memset(z, 0, 4 * (size_t)nr); nh = 0;
                for (int64_t b = b0; b < b1; b++) { const uint64_t *pl = d->pl + (size_t)b * d->F * NW;
                    for (int c = 0; c < C; c++) { if (!on[c] || !n[c]) continue; const int lf = strength(lfs[c], n[c]); if (!fire(pl, l + (size_t)c * ML, n[c], lf, o)) continue;
                        for (int k = 0; k < lf; k++) { if (nh == capn) { h = realloc(h, sizeof(hitrec) * capn * 2); vw *nb = _mm_malloc(sizeof(vw) * capn * 2, 64); memcpy(nb, hb, sizeof(vw) * nh); _mm_free(hb); hb = nb; capn *= 2; }
                            hb[nh] = o[k]; h[nh++] = (hitrec){c, (int32_t)(b - b0)}; if (w[c]) addf(z + NR * (b - b0), (const uint64_t *)&o[k], w[c] * on[c]); } } }
                float zm = z[u]; for (int i = 0; i < nr / 64; i++) for (uint64_t x = ok[i]; x; x &= x - 1) { const float q = z[i * 64 + _tzcnt_u64(x)]; if (q > zm) zm = q; }
                double sum = exp(z[u] - zm); const double eu = sum; for (int i = 0; i < nr / 64; i++) { uint64_t x = ok[i]; for (int r = 0; r < 64; r++) { float *q = z + i * 64 + r; if (x >> r & 1) { *q = expf(*q - zm); sum += *q; } else if (i * 64 + r != u) *q = 0; } }
                z[u] = (float)eu; const float is = (float)(1 / sum); for (int r = 0; r < nr; r++) z[r] *= is; L -= log(eu / sum + 1e-30);
                if (!soft) z[u] -= 1;
                else { const float *q = soft + d->a[p]; double qs = q[u]; for (int i = 0; i < nr / 64; i++) for (uint64_t x = ok[i]; x; x &= x - 1) qs += q[i * 64 + _tzcnt_u64(x)]; const float k = (float)(lam / (qs + 1e-30));
                    z[u] -= (float)(1 - lam) + k * q[u]; for (int i = 0; i < nr / 64; i++) for (uint64_t x = ok[i]; x; x &= x - 1) { const int j = i * 64 + (int)_tzcnt_u64(x); z[j] -= k * q[j]; } }
                for (size_t q = 0; q < nh; q++) g[h[q].c] += on[h[q].c] * sumf(z + NR * (size_t)h[q].b, (const uint64_t *)&hb[q]);
            }
            step++; const float ib = 1.f / (s1 - s0), f1 = (float)(1 - pow(.9, step)), f2 = (float)(1 - pow(.999, step)), a = (float)(lr * (step < steps * .5 ? 1 : 2 * (1 - (double)step / steps) + .02));
            for (int c = 0; c < C; c++) { const float q = g[c] * ib + (float)l2 * w[c]; m1[c] = .9f * m1[c] + .1f * q; m2[c] = .999f * m2[c] + .001f * q * q; const float den = sqrtf(m2[c] / f2) + (float)g_eps; float x = w[c] - a * (m1[c] / f1) / den; if (l1 > 0) { const float t = (float)l1 * a / den; x = x > t ? x - t : x < -t ? x + t : 0; } w[c] = x; }
            if (step > steps / 2) { for (int c = 0; c < C; c++) av[c] += w[c]; na++; }
        } last = L / ne; }
    if (na) for (int c = 0; c < C; c++) w[c] = l1 > 0 && w[c] == 0 ? 0 : (float)(av[c] / na);
    free(l); free(n); free(g); free(m1); free(m2); free(on); free(av); _mm_free(z); free(h); _mm_free(hb); free(ord); return last;
}

/* Clauses grown one after the other with the gradient of the softmax over the page (the method of worker glassbox, grow.c): the next literal is the one with the
 * largest G^2 / (H + lam) over the rows that are still covered, G and H the sums of g = p - y and h = p (1 - p); the vote is - nu G / (H + lam).
 * The first literal is never a negated one. Every round uses a random share `sub` of the examples and only rows with h > hmin.
 * z0: scores to start from (rows of d) or NULL. cp: rounds + 1, ci: rounds x most (j: fact j, NF + j: not fact j), w: votes in logits. Returns the number of clauses. */
static inline __m512 expv(__m512 x) {   /* e^x, relative error below 2e-7 */
    x = _mm512_max_ps(x, _mm512_set1_ps(-87.f)); const __m512 n = _mm512_roundscale_ps(_mm512_mul_ps(x, _mm512_set1_ps(1.44269504f)), 8), r = _mm512_fnmadd_ps(n, _mm512_set1_ps(1.42860677e-6f), _mm512_fnmadd_ps(n, _mm512_set1_ps(.693145752f), x));
    __m512 p = _mm512_set1_ps(1.f / 720); p = _mm512_fmadd_ps(p, r, _mm512_set1_ps(1.f / 120)); p = _mm512_fmadd_ps(p, r, _mm512_set1_ps(1.f / 24)); p = _mm512_fmadd_ps(p, r, _mm512_set1_ps(1.f / 6)); p = _mm512_fmadd_ps(p, r, _mm512_set1_ps(.5f)); p = _mm512_fmadd_ps(p, r, _mm512_set1_ps(1.f)); p = _mm512_fmadd_ps(p, r, _mm512_set1_ps(1.f)); return _mm512_scalef_ps(p, n); }
API int rb_grow(const data *d, const int32_t *ex, int ne, int rounds, int most, double nu, double lam, double minh, double sub, double hmin, uint64_t seed, const float *z0, int32_t *cp, int32_t *ci, double *w, double *loss) {
    const int F = d->F, np = d->np; int64_t N = 0; for (int p = 0; p < np; p++) if (d->a[p] + d->m[p] > N) N = d->a[p] + d->m[p]; const int64_t nb = d->bo[np], NZ = nb * NR;   /* z, g, h are kept block by block: row r of page p is at bo[p] * NR + r */
    float *z = _mm_malloc(4 * NZ, 64), *g = _mm_malloc(4 * NZ, 64), *h = _mm_malloc(4 * NZ, 64); memset(z, 0, 4 * NZ); if (z0) for (int p = 0; p < np; p++) memcpy(z + d->bo[p] * NR, z0 + d->a[p], 4 * (size_t)d->m[p]);
    int64_t *ip = malloc(8 * (NZ + 1)); int64_t *row = malloc(8 * NZ); int64_t nn = 0; for (int p = 0; p < np; p++) for (int64_t q = d->bo[p] * NR, r = 0; q < d->bo[p + 1] * NR; q++, r++) { ip[q] = nn; row[q] = r < d->m[p] ? d->a[p] + r : -1; if (r < d->m[p]) for (int i = 0; i < FW; i++) nn += _mm_popcnt_u64(d->bits[row[q] * FW + i]); } ip[NZ] = nn;
    uint16_t *ix = malloc(2 * nn); nn = 0; for (int64_t q = 0; q < NZ; q++) if (row[q] >= 0) for (int i = 0; i < FW; i++) for (uint64_t x = d->bits[row[q] * FW + i]; x; x &= x - 1) ix[nn++] = (uint16_t)(i * 64 + _tzcnt_u64(x));
    int32_t *cov = malloc(4 * NZ); double *GH = _mm_malloc(16 * F, 64); uint8_t *used = malloc(F); uint64_t rs = seed * 0x9E3779B97F4A7C15ULL + 88172645463325252ULL; for (int i = 0; i < 9; i++) rnd(&rs); int made = 0; cp[0] = 0;
    uint8_t *drawn = malloc(np); const __m512 vh = _mm512_set1_ps((float)hmin);
    for (int r = 0; r < rounds; r++) {
        memset(drawn, 0, np); double L = 0; int cnt = 0, m = 0; double TG = 0, TH = 0;
        for (int e = 0; e < ne; e++) { if (uni(&rs) >= sub) continue; const int p = ex[2 * e], u = ex[2 * e + 1]; const int64_t o = d->bo[p] * NR; const int nv = (int)(d->bo[p + 1] - d->bo[p]) * NR / 16; const uint16_t *ok = (const uint16_t *)(d->ok + d->bo[p] * NW); float *zz = z + o, *gg = g + o, *hh = h + o; __m512 mx = _mm512_set1_ps(zz[u]);
            if (!drawn[p]) { drawn[p] = 1; memset(gg, 0, 64 * nv); memset(hh, 0, 64 * nv); }
            for (int i = 0; i < nv; i++) mx = _mm512_mask_max_ps(mx, ok[i], mx, _mm512_load_ps(zz + 16 * i)); const float top = _mm512_reduce_max_ps(mx); const __m512 vt = _mm512_set1_ps(top); __m512 sm = _mm512_setzero_ps(); __m512 pe[256]; __m512 *P = nv <= 256 ? pe : _mm_malloc(64 * nv, 64);
            for (int i = 0; i < nv; i++) { const __mmask16 k = ok[i] | (u / 16 == i ? 1 << (u & 15) : 0); P[i] = k ? _mm512_maskz_mov_ps(k, expv(_mm512_sub_ps(_mm512_load_ps(zz + 16 * i), vt))) : _mm512_setzero_ps(); sm = _mm512_add_ps(sm, P[i]); }
            const float s = _mm512_reduce_add_ps(sm); const __m512 is = _mm512_set1_ps(1 / s); for (int i = 0; i < nv; i++) { const __m512 q = _mm512_mul_ps(P[i], is); _mm512_store_ps(gg + 16 * i, _mm512_add_ps(_mm512_load_ps(gg + 16 * i), q)); _mm512_store_ps(hh + 16 * i, _mm512_add_ps(_mm512_load_ps(hh + 16 * i), _mm512_fnmadd_ps(q, q, q))); }
            gg[u] -= 1; L += log(s) + top - zz[u]; cnt++; if (P != pe) _mm_free(P); }
        loss[r] = cnt ? L / cnt : 0;
        for (int p = 0; p < np; p++) if (drawn[p]) for (int64_t q = d->bo[p] * NR / 16; q < d->bo[p + 1] * NR / 16; q++) for (unsigned k = _mm512_cmp_ps_mask(_mm512_load_ps(h + 16 * q), vh, _CMP_GT_OQ); k; k &= k - 1) { const int i = (int)(16 * q) + (int)_tzcnt_u32(k); cov[m++] = i; TG += g[i]; TH += h[i]; }
        memset(used, 0, F); double best = 0; int len = 0; int32_t *lit = ci + cp[made];
        while (len < most) {
            memset(GH, 0, 16 * F); for (int k = 0; k < m; k++) { const int i = cov[k]; const __m128d v = _mm_set_pd(h[i], g[i]); for (int64_t t = ip[i]; t < ip[i + 1]; t++) _mm_store_pd(GH + 2 * ix[t], _mm_add_pd(_mm_load_pd(GH + 2 * ix[t]), v)); }
            int bj = -1; double top = best;
            for (int j = 0; j < F; j++) { if (used[j]) continue; const double G = GH[2 * j], H = GH[2 * j + 1]; double v; if (H >= minh && (v = G * G / (H + lam)) > top * 1.0001) { top = v; bj = j; }
                if (len) { const double gn = TG - G, hn = TH - H; if (hn >= minh && (v = gn * gn / (hn + lam)) > top * 1.0001) { top = v; bj = NF + j; } } }
            if (bj < 0) break;
            best = top; lit[len++] = bj; const int a = bj & (NF - 1), want = bj < NF; used[a] = 1; int k2 = 0; TG = TH = 0; for (int k = 0; k < m; k++) { const int i = cov[k]; if ((int)(d->bits[row[i] * FW + (a >> 6)] >> (a & 63) & 1) == want) { cov[k2++] = i; TG += g[i]; TH += h[i]; } } m = k2; }
        if (!len) continue;
        const double v = -nu * TG / (TH + lam); w[made] = v; cp[made + 1] = cp[made] + len; made++; int16_t l[16]; for (int t = 0; t < len; t++) l[t] = (int16_t)lit[t];
        for (int64_t b = 0; b < nb; b++) { vw o; if (fire(d->pl + (size_t)b * F * NW, l, len, 1, &o)) addf(z + b * NR, (const uint64_t *)&o, (float)v); }
    }
    _mm_free(z); _mm_free(g); _mm_free(h); free(ip); free(row); free(ix); free(cov); _mm_free(GH); free(used); free(drawn); return made;
}
