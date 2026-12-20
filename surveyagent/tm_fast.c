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
                        for (int i = 0; i < L; i++) {
                            const int16_t v0 = sc[i];
                            const int16_t inc = lit[i] & (v0 < top) & !(full & (v0 == n16));
                            const int16_t dec = nlit[i] & m[i] & (v0 > 1);
                            sc[i] = (int16_t)(v0 + inc - dec);
                        }
                        wk[c]++;
                    } else {
                        for (int i = 0; i < L; i++) sc[i] = (int16_t)(sc[i] - (m[i] & (sc[i] > 1)));
                    }
                } else if (out[c]) {
                    for (int i = 0; i < L; i++) {
                        const int16_t v0 = sc[i];
                        sc[i] = (int16_t)(v0 + (nlit[i] & (v0 <= n16) & !(full & (v0 == n16))));
                    }
                    if (wk[c] > 1) wk[c]--;
                } else {
                    continue;
                }
                ck[c] = relist(sc, ik + (size_t)c * (L + 1), L, N);
            }
        }
    }
    free(lit); free(nlit); free(pool); free(idx); free(cnt); free(out); free(ord);
}
