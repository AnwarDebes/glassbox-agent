/* One training epoch of the multi-class weighted Tsetlin Machine in gbx/tm.py,
 * in C. Same update rule: Type I feedback with boosted true-positive feedback,
 * Type II feedback, integer clause weights, optional literal budget. The state
 * and weight arrays are the ones gbx/tm.py uses, so inference stays in Python.
 *
 * What makes it fast:
 *   - every clause keeps a short list of the literals it includes, so a clause
 *     is evaluated by looking at those few literals instead of all of them;
 *   - "forget with probability 1/s" reads a window of a pre-drawn random 0/1
 *     pool, so the feedback loops have no branches and the compiler can
 *     vectorise them.
 *
 *   gcc -O3 -march=native -shared -fPIC tm_fast.c -o tm_fast.so
 */
#include <stdint.h>
#include <stdlib.h>

#define POOL (1 << 18)

static inline uint64_t rnd(uint64_t *s) {
    uint64_t x = *s;
    x ^= x << 13; x ^= x >> 7; x ^= x << 17;
    return *s = x;
}

/* rebuild the list of included literals of one clause; returns how many */
static inline int relist(const int16_t *sc, int16_t *idx, int L, int N) {
    int n = 0;
    for (int j = 0; j < L; j++) { idx[n] = (int16_t)j; n += sc[j] > N; }
    return n;
}

/* How negated literals are learned, as in gbx/tm.py: 0 standard, 1 on demand (a "NOT x" is only recruited by
 * Type II feedback, to reject a false positive, and then reinforced like any other), 2 never. With sparse features
 * the standard rule fills every clause with "NOT <rare feature>"; on demand keeps the few that separate classes. */
static int g_neg = 0;
void tm_set_negation(int mode) { g_neg = mode; }

/* Which other class an example is held against: 0 any one by chance, 1 every second time the one that at present comes closest
 * to being taken for the right answer. With a hundred classes chance alone seldom meets the ones that are mixed up. */
static int g_rival = 0;
void tm_set_rival(int mode) { g_rival = mode; }

void tm_fit_epoch(int16_t *state, int32_t *w, const uint8_t *X, const int32_t *y, int n, int K, int C, int F,
                  int T, double s, int N, int max_lit, uint64_t seed) {
    const int L = 2 * F;
    uint64_t rs = seed * 0x9E3779B97F4A7C15ULL + 88172645463325252ULL;
    const int thr8 = (int)(256.0 / s + 0.5);
    int16_t *lit = malloc(sizeof(int16_t) * L), *nlit = malloc(sizeof(int16_t) * L);
    int16_t *pool = malloc(sizeof(int16_t) * (POOL + L));
    int16_t *idx = malloc(sizeof(int16_t) * (size_t)K * C * (L + 1));
    int *cnt = malloc(sizeof(int) * (size_t)K * C);
    uint8_t *out = malloc(C);
    int *ord = malloc(sizeof(int) * (size_t)n);

    for (int i = 0; i < POOL + L; i += 8) {
        uint64_t r = rnd(&rs);
        for (int b = 0; b < 8 && i + b < POOL + L; b++, r >>= 8) pool[i + b] = (int16_t)((int)(r & 0xFF) < thr8);
    }
    for (int kc = 0; kc < K * C; kc++)
        cnt[kc] = relist(state + (size_t)kc * L, idx + (size_t)kc * (L + 1), L, N);
    for (int i = 0; i < n; i++) ord[i] = i;
    for (int i = n - 1; i > 0; i--) {
        int j = (int)(rnd(&rs) % (uint64_t)(i + 1)), t = ord[i];
        ord[i] = ord[j]; ord[j] = t;
    }

    for (int it = 0; it < n; it++) {
        const uint8_t *x = X + (size_t)ord[it] * F;
        for (int j = 0; j < F; j++) {
            lit[j] = x[j]; nlit[j] = !x[j];
            lit[F + j] = !x[j]; nlit[F + j] = x[j];
        }
        const int yy = y[ord[it]];
        int q = (int)(rnd(&rs) % (uint64_t)(K - 1));
        if (q >= yy) q++;
        if (g_rival && (rnd(&rs) & 1)) {
            long best = -1000000000L;
            for (int k = 0; k < K; k++) {
                if (k == yy) continue;
                const int32_t *wk = w + (size_t)k * C;
                const int16_t *ik = idx + (size_t)k * C * (L + 1);
                const int *ck = cnt + (size_t)k * C;
                long v = 0;
                for (int c = 0; c < C; c++) {
                    const int16_t *ic = ik + (size_t)c * (L + 1);
                    int o = 1;
                    for (int t = 0; t < ck[c]; t++) if (!lit[ic[t]]) { o = 0; break; }
                    if (o) v += (c & 1) ? -wk[c] : wk[c];
                }
                if (v > best) { best = v; q = k; }
            }
        }
        for (int pass = 0; pass < 2; pass++) {
            const int k = pass ? q : yy, positive = !pass;
            int16_t *st = state + (size_t)k * C * L;
            int32_t *wk = w + (size_t)k * C;
            int16_t *ik = idx + (size_t)k * C * (L + 1);
            int *ck = cnt + (size_t)k * C;
            long v = 0;
            for (int c = 0; c < C; c++) {
                const int16_t *ic = ik + (size_t)c * (L + 1);
                int o = 1;
                for (int t = 0; t < ck[c]; t++) if (!lit[ic[t]]) { o = 0; break; }
                out[c] = (uint8_t)o;
                if (o) v += (c & 1) ? -wk[c] : wk[c];
            }
            if (v > T) v = T;
            if (v < -T) v = -T;
            const double p = positive ? (T - v) / (2.0 * T) : (T + v) / (2.0 * T);
            const uint32_t pthr = (uint32_t)(p * 4294967295.0);
            for (int c = 0; c < C; c++) {
                if ((uint32_t)rnd(&rs) >= pthr) continue;
                const int pos_clause = !(c & 1);
                const int type1 = positive ? pos_clause : !pos_clause;
                int16_t *sc = st + (size_t)c * L;
                const int16_t full = (int16_t)(max_lit > 0 && ck[c] >= max_lit);
                const int16_t top = (int16_t)(2 * N), n16 = (int16_t)N;
                if (type1) {
                    const int16_t *m = pool + (rnd(&rs) % POOL);
                    if (out[c]) {
                        const int16_t og = (int16_t)(g_neg == 0), o2 = (int16_t)(g_neg != 2);
                        for (int i = 0; i < F; i++) {
                            const int16_t v0 = sc[i];
                            const int16_t inc = lit[i] & (v0 < top) & !(full & (v0 == n16));
                            const int16_t dec = nlit[i] & m[i] & (v0 > 1);
                            sc[i] = (int16_t)(v0 + inc - dec);
                        }
                        for (int i = F; i < L; i++) {   /* negated literals: on demand only reinforces the ones already included */
                            const int16_t v0 = sc[i];
                            const int16_t inc = lit[i] & (v0 < top) & !(full & (v0 == n16)) & (og | (o2 & (v0 > n16)));
                            const int16_t dec = nlit[i] & m[i] & (v0 > 1);
                            sc[i] = (int16_t)(v0 + inc - dec);
                        }
                        wk[c]++;
                    } else {
                        for (int i = 0; i < L; i++) sc[i] = (int16_t)(sc[i] - (m[i] & (sc[i] > 1)));
                    }
                } else if (out[c]) {
                    const int lim = g_neg == 2 ? F : L;
                    for (int i = 0; i < lim; i++) {
                        const int16_t v0 = sc[i];
                        sc[i] = (int16_t)(v0 + (nlit[i] & (v0 <= n16) & !(full & (v0 == n16))));
                    }
                    if (wk[c] > 1) wk[c]--;
                } else {
                    continue;
                }
                ck[c] = relist(sc, ik + (size_t)c * (L + 1), L, N);
                /* the literal budget is a real cap: a clause with room used to take in every literal on offer at once;
                   the newcomers beyond the budget are sent back, starting from a random one */
                if (max_lit > 0 && ck[c] > max_lit) {
                    int16_t *ic = ik + (size_t)c * (L + 1);
                    const int have = ck[c], start = (int)(rnd(&rs) % (uint64_t)have);
                    int over = have - max_lit;
                    for (int t = 0; t < have && over > 0; t++) {
                        const int j = ic[start + t < have ? start + t : start + t - have];
                        if (sc[j] == N + 1) { sc[j] = (int16_t)N; over--; }
                    }
                    ck[c] = relist(sc, ic, L, N);
                }
            }
        }
    }
    free(lit); free(nlit); free(pool); free(idx); free(cnt); free(out); free(ord);
}

/* Coalesced Tsetlin Machine (Glimsdal and Granmo 2021): one pool of C clauses shared by all K classes. Every class
 * keeps a signed integer weight per clause, so a clause can speak for one class and against another. state is
 * C x 2F, w is K x C. For the true class the clauses it weights >= 0 get Type I feedback and the others Type II,
 * and the weight of every firing clause goes up; for one random other class it is the mirror image and the
 * weight goes down. Same literal budget and negation modes as above. */
void cotm_fit_epoch(int16_t *state, int32_t *w, const uint8_t *X, const int32_t *y, int n, int K, int C, int F,
                    int T, double s, int N, int max_lit, uint64_t seed) {
    const int L = 2 * F;
    uint64_t rs = seed * 0x9E3779B97F4A7C15ULL + 88172645463325252ULL;
    const int thr8 = (int)(256.0 / s + 0.5);
    int16_t *lit = malloc(sizeof(int16_t) * L), *nlit = malloc(sizeof(int16_t) * L);
    int16_t *pool = malloc(sizeof(int16_t) * (POOL + L));
    int16_t *idx = malloc(sizeof(int16_t) * (size_t)C * (L + 1));
    int *cnt = malloc(sizeof(int) * (size_t)C);
    uint8_t *out = malloc(C);
    int *ord = malloc(sizeof(int) * (size_t)n);
    for (int i = 0; i < POOL + L; i += 8) {
        uint64_t r = rnd(&rs);
        for (int b = 0; b < 8 && i + b < POOL + L; b++, r >>= 8) pool[i + b] = (int16_t)((int)(r & 0xFF) < thr8);
    }
    for (int c = 0; c < C; c++) cnt[c] = relist(state + (size_t)c * L, idx + (size_t)c * (L + 1), L, N);
    for (int i = 0; i < n; i++) ord[i] = i;
    for (int i = n - 1; i > 0; i--) { int j = (int)(rnd(&rs) % (uint64_t)(i + 1)), t = ord[i]; ord[i] = ord[j]; ord[j] = t; }
    const int16_t top = (int16_t)(2 * N), n16 = (int16_t)N;
    const int16_t og = (int16_t)(g_neg == 0), o2 = (int16_t)(g_neg != 2);

    for (int it = 0; it < n; it++) {
        const uint8_t *x = X + (size_t)ord[it] * F;
        for (int j = 0; j < F; j++) { lit[j] = x[j]; nlit[j] = !x[j]; lit[F + j] = !x[j]; nlit[F + j] = x[j]; }
        const int yy = y[ord[it]];
        int q = (int)(rnd(&rs) % (uint64_t)(K - 1));
        if (q >= yy) q++;
        for (int c = 0; c < C; c++) {
            const int16_t *ic = idx + (size_t)c * (L + 1);
            int o = 1;
            for (int t = 0; t < cnt[c]; t++) if (!lit[ic[t]]) { o = 0; break; }
            out[c] = (uint8_t)o;
        }
        for (int pass = 0; pass < 2; pass++) {
            const int k = pass ? q : yy, positive = !pass, step = positive ? 1 : -1;
            int32_t *wk = w + (size_t)k * C;
            long v = 0;
            for (int c = 0; c < C; c++) if (out[c]) v += wk[c];
            if (v > T) v = T;
            if (v < -T) v = -T;
            const double p = positive ? (T - v) / (2.0 * T) : (T + v) / (2.0 * T);
            const uint32_t pthr = (uint32_t)(p * 4294967295.0);
            for (int c = 0; c < C; c++) {
                if ((uint32_t)rnd(&rs) >= pthr) continue;
                const int type1 = positive ? (wk[c] >= 0) : (wk[c] < 0);
                int16_t *sc = state + (size_t)c * L;
                const int16_t full = (int16_t)(max_lit > 0 && cnt[c] >= max_lit);
                if (type1) {
                    const int16_t *m = pool + (rnd(&rs) % POOL);
                    if (out[c]) {
                        for (int i = 0; i < F; i++) {
                            const int16_t v0 = sc[i];
                            sc[i] = (int16_t)(v0 + (lit[i] & (v0 < top) & !(full & (v0 == n16))) - (nlit[i] & m[i] & (v0 > 1)));
                        }
                        for (int i = F; i < L; i++) {
                            const int16_t v0 = sc[i];
                            sc[i] = (int16_t)(v0 + (lit[i] & (v0 < top) & !(full & (v0 == n16)) & (og | (o2 & (v0 > n16)))) - (nlit[i] & m[i] & (v0 > 1)));
                        }
                        wk[c] += step;
                    } else {
                        for (int i = 0; i < L; i++) sc[i] = (int16_t)(sc[i] - (m[i] & (sc[i] > 1)));
                    }
                } else if (out[c]) {
                    const int lim = g_neg == 2 ? F : L;
                    for (int i = 0; i < lim; i++) { const int16_t v0 = sc[i]; sc[i] = (int16_t)(v0 + (nlit[i] & (v0 <= n16) & !(full & (v0 == n16)))); }
                    wk[c] += step;
                } else continue;
                int16_t *ic = idx + (size_t)c * (L + 1);
                cnt[c] = relist(sc, ic, L, N);
                if (max_lit > 0 && cnt[c] > max_lit) {
                    const int have = cnt[c], start = (int)(rnd(&rs) % (uint64_t)have);
                    int over = have - max_lit;
                    for (int t = 0; t < have && over > 0; t++) { const int j = ic[start + t < have ? start + t : start + t - have]; if (sc[j] == N + 1) { sc[j] = (int16_t)N; over--; } }
                    cnt[c] = relist(sc, ic, L, N);
                }
            }
        }
    }
    free(lit); free(nlit); free(pool); free(idx); free(cnt); free(out); free(ord);
}

/* Learning to rank: the examples are pages, each with the control a person used and many that nobody touched. One set of
 * C clauses (even ones speak for a control, odd ones against it) is trained on pairs from the same page: the used control
 * and, out of `tries` random others, the one the machine likes best now. With d = score(used) - score(other), cut to
 * [-T, T], every clause is chosen for feedback with probability (T - d) / 2T: the used control teaches the clauses for
 * it (Type I) and corrects those against it (Type II), the other control the other way round.
 * page: first row, rows, used row for each example; skip marks rows that are no wrong answer.
 * With a teacher, `like` holds how much it likes every row (a network that was trained on the same pages, times 100). Half of the
 * time the better one of a pair is then not the used control but one the teacher likes, and the other must lie `margin` below it. */
typedef struct { int16_t *lit, *nlit, *pool, *idx; int *cnt; int C, F, L, N, cap; uint64_t rs; } ranker;
static long rk_score(const ranker *r, const int32_t *w, const uint8_t *x, uint8_t *out) {
    long v = 0;
    for (int c = 0; c < r->C; c++) {
        const int16_t *ic = r->idx + (size_t)c * (r->L + 1);
        int o = 1;
        for (int t = 0; t < r->cnt[c]; t++) { const int j = ic[t]; if (j < r->F ? !x[j] : x[j - r->F]) { o = 0; break; } }
        if (out) out[c] = (uint8_t)o;
        if (o) v += (c & 1) ? -w[c] : w[c];
    }
    return v;
}
static void rk_teach(ranker *r, int16_t *state, int32_t *w, const uint8_t *x, const uint8_t *out, int used, uint32_t pthr) {
    const int F = r->F, L = r->L; const int16_t top = (int16_t)(2 * r->N), n16 = (int16_t)r->N, og = (int16_t)(g_neg == 0), o2 = (int16_t)(g_neg != 2);
    for (int j = 0; j < F; j++) { r->lit[j] = x[j]; r->nlit[j] = !x[j]; r->lit[F + j] = !x[j]; r->nlit[F + j] = x[j]; }
    const int16_t *lit = r->lit, *nlit = r->nlit;
    for (int c = 0; c < r->C; c++) {
        if ((uint32_t)rnd(&r->rs) >= pthr) continue;
        const int type1 = used ? !(c & 1) : (c & 1); int16_t *sc = state + (size_t)c * L; const int16_t full = (int16_t)(r->cap > 0 && r->cnt[c] >= r->cap);
        if (type1) {
            const int16_t *m = r->pool + (rnd(&r->rs) % POOL);
            if (out[c]) {
                for (int i = 0; i < F; i++) { const int16_t v0 = sc[i]; sc[i] = (int16_t)(v0 + (lit[i] & (v0 < top) & !(full & (v0 == n16))) - (nlit[i] & m[i] & (v0 > 1))); }
                for (int i = F; i < L; i++) { const int16_t v0 = sc[i]; sc[i] = (int16_t)(v0 + (lit[i] & (v0 < top) & !(full & (v0 == n16)) & (og | (o2 & (v0 > n16)))) - (nlit[i] & m[i] & (v0 > 1))); }
                w[c]++;
            } else for (int i = 0; i < L; i++) sc[i] = (int16_t)(sc[i] - (m[i] & (sc[i] > 1)));
        } else if (out[c]) {
            const int lim = g_neg == 2 ? F : L;
            for (int i = 0; i < lim; i++) { const int16_t v0 = sc[i]; sc[i] = (int16_t)(v0 + (nlit[i] & (v0 <= n16) & !(full & (v0 == n16)))); }
            if (w[c] > 1) w[c]--;
        } else continue;
        int16_t *ic = r->idx + (size_t)c * (L + 1); r->cnt[c] = relist(sc, ic, L, r->N);
        if (r->cap > 0 && r->cnt[c] > r->cap) {
            const int have = r->cnt[c], start = (int)(rnd(&r->rs) % (uint64_t)have); int over = have - r->cap;
            for (int t = 0; t < have && over > 0; t++) { const int j = ic[start + t < have ? start + t : start + t - have]; if (sc[j] == r->N + 1) { sc[j] = n16; over--; } }
            r->cnt[c] = relist(sc, ic, L, r->N);
        }
    }
}
void tm_fit_rank(int16_t *state, int32_t *w, const uint8_t *X, const uint8_t *skip, const int32_t *page, int n, int C, int F,
                 int T, double s, int N, int max_lit, int tries, const int32_t *like, int margin, uint64_t seed) {
    ranker r = {0}; const int L = 2 * F, thr8 = (int)(256.0 / s + 0.5);
    r.C = C; r.F = F; r.L = L; r.N = N; r.cap = max_lit; r.rs = seed * 0x9E3779B97F4A7C15ULL + 88172645463325252ULL;
    r.lit = malloc(sizeof(int16_t) * L); r.nlit = malloc(sizeof(int16_t) * L); r.pool = malloc(sizeof(int16_t) * (POOL + L)); r.idx = malloc(sizeof(int16_t) * (size_t)C * (L + 1)); r.cnt = malloc(sizeof(int) * (size_t)C);
    uint8_t *oa = malloc(C), *ob = malloc(C); int *ord = malloc(sizeof(int) * (size_t)n);
    for (int i = 0; i < POOL + L; i += 8) { uint64_t q = rnd(&r.rs); for (int b = 0; b < 8 && i + b < POOL + L; b++, q >>= 8) r.pool[i + b] = (int16_t)((int)(q & 0xFF) < thr8); }
    for (int c = 0; c < C; c++) r.cnt[c] = relist(state + (size_t)c * L, r.idx + (size_t)c * (L + 1), L, N);
    for (int i = 0; i < n; i++) ord[i] = i;
    for (int i = n - 1; i > 0; i--) { int j = (int)(rnd(&r.rs) % (uint64_t)(i + 1)), t = ord[i]; ord[i] = ord[j]; ord[j] = t; }
    for (int it = 0; it < n; it++) {
        const int32_t *p = page + (size_t)ord[it] * 3; if (p[1] < 2) continue;
        int best = -1, a = p[2]; long bv = 0;
        if (like && (rnd(&r.rs) & 3)) { a = p[0] + (int)(rnd(&r.rs) % (uint64_t)p[1]); const int look = 1 + (int)(rnd(&r.rs) % 24); for (int t = 0; t < look; t++) { const int q = p[0] + (int)(rnd(&r.rs) % (uint64_t)p[1]); if (like[q] > like[a]) a = q; } }
        for (int t = 0; t < tries; t++) { const int q = p[0] + (int)(rnd(&r.rs) % (uint64_t)p[1]); if (like ? q == a || like[q] > like[a] - margin : skip[q]) continue; const long v = rk_score(&r, w, X + (size_t)q * F, NULL); if (best < 0 || v > bv) { best = q; bv = v; } }
        if (best < 0) continue;
        const uint8_t *xa = X + (size_t)a * F, *xb = X + (size_t)best * F;
        long d = rk_score(&r, w, xa, oa) - rk_score(&r, w, xb, ob); if (d > T) d = T; if (d < -T) d = -T;
        const uint32_t pthr = (uint32_t)((T - d) / (2.0 * T) * 4294967295.0);
        rk_teach(&r, state, w, xa, oa, 1, pthr); rk_score(&r, w, xb, ob); rk_teach(&r, state, w, xb, ob, 0, pthr);
    }
    free(r.lit); free(r.nlit); free(r.pool); free(r.idx); free(r.cnt); free(oa); free(ob); free(ord);
}

#ifdef TM_MAIN
/* The same trainer as a program, for machines where the compiler and Python differ in word size (a 32-bit gcc
   next to a 64-bit Python cannot build a loadable library, but its program runs).   tm_fast in.bin out.bin
   in:  int32 n K C F T N max_lit epochs seed negation coalesced, double s, X[n*F] uint8, y[n] int32, state[K*C*2F] int16, w[K*C] int32
        coalesced = 2 + tries means learning to rank: K is 1, y[n] says which rows are no wrong answer, and the pages follow the
        weights as int32 count, then first row, rows, used row for each; then int32 margin, and with margin >= 0 the
        teacher's int32 score of every row
   out: state, w                                                                                                   */
#include <stdio.h>
int main(int argc, char **argv) {
    int h[11]; double s;
    FILE *f = argc > 2 ? fopen(argv[1], "rb") : NULL;
    if (!f || fread(h, sizeof(int), 11, f) != 11 || fread(&s, sizeof(double), 1, f) != 1) return 2;
    const int rank = h[10] > 1; size_t n = h[0], K = h[1], C = h[2], F = h[3], ns = (h[10] ? 1 : K) * C * 2 * F, nw = K * C;
    uint8_t *X = malloc(n * F); int32_t *y = malloc(n * sizeof(int32_t));
    int16_t *state = malloc(ns * sizeof(int16_t)); int32_t *w = malloc(nw * sizeof(int32_t));
    if (!X || !y || !state || !w) return 3;
    if (fread(X, 1, n * F, f) != n * F || fread(y, sizeof(int32_t), n, f) != n || fread(state, sizeof(int16_t), ns, f) != ns || fread(w, sizeof(int32_t), nw, f) != nw) return 4;
    if (rank) {
        int32_t np; if (fread(&np, sizeof(int32_t), 1, f) != 1) return 4;
        int32_t *page = malloc((size_t)np * 3 * sizeof(int32_t)); uint8_t *skip = malloc(n); if (!page || !skip) return 3;
        if (fread(page, sizeof(int32_t), (size_t)np * 3, f) != (size_t)np * 3) return 4;
        for (size_t i = 0; i < n; i++) skip[i] = y[i] != 0;
        int32_t margin = -1, *like = NULL; if (fread(&margin, sizeof(int32_t), 1, f) == 1 && margin >= 0) { like = malloc(n * sizeof(int32_t)); if (!like || fread(like, sizeof(int32_t), n, f) != n) return 4; }
        tm_set_negation(h[9]);
        for (int e = 0; e < h[7]; e++) tm_fit_rank(state, w, X, skip, page, np, h[2], h[3], h[4], s, h[5], h[6], h[10] - 2, like, margin, (uint64_t)h[8] * 1000 + e);
        h[7] = 0;
    }
    fclose(f);
    tm_set_negation(h[9]);
    for (int e = 0; e < h[7]; e++) (h[10] ? cotm_fit_epoch : tm_fit_epoch)(state, w, X, y, h[0], h[1], h[2], h[3], h[4], s, h[5], h[6], (uint64_t)h[8] * 1000 + e);
    f = fopen(argv[2], "wb");
    if (!f) return 5;
    fwrite(state, sizeof(int16_t), ns, f); fwrite(w, sizeof(int32_t), nw, f); fclose(f);
    return 0;
}
#endif
