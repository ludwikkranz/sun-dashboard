// The STOMPS neural net (a U-Net, see research/rain/bench/s/lnet.py) in plain C, compiled to WebAssembly by build.sh.
// Pictures are stored channel by channel. Weights arrive as 32-bit floats in the order of layout() in export.py.
typedef float v4 __attribute__((vector_size(16)));
typedef float u4 __attribute__((vector_size(16), aligned(4)));
typedef int i4 __attribute__((vector_size(16)));
#define N 160
#define LD(p) (*(const u4 *)(p))
#define ST(p, v) (*(u4 *)(p) = (u4)(v))
#define S4(x) ((v4){(x), (x), (x), (x)})
#define PICK(c, p, q) ((v4)(((c) & (i4)(p)) | (~(c) & (i4)(q))))
#define E(n) __attribute__((export_name(n)))
static float weights[1700000], in[12 * N * N], out[24 * N * N], skip0[32 * N * N], skip1[64 * 80 * 80], skip2[96 * 40 * 40], skip3[128 * 20 * 20], a[96 * N * N], b[96 * N * N], pad[256 * 24 * 24 + 160 * 84 * 84 + 97 * 164 * 164];
static float packed[4 * 9 * 256];
static const float *w;
E("weights") float *get_weights(void) { return weights; }
E("input") float *get_in(void) { return in; }
E("output") float *get_out(void) { return out; }
void *memcpy(void *d, const void *s, unsigned long n) { char *p = d; const char *q = s; while (n--) *p++ = *q++; return d; }
void *memset(void *d, int c, unsigned long n) { char *p = d; while (n--) *p++ = c; return d; }
static inline v4 expv(v4 x) { // e^x, good to about 1e-6 for the range used here
  x = PICK((i4)(x < S4(-80.f)), S4(-80.f), x); x = PICK((i4)(x > S4(80.f)), S4(80.f), x);
  v4 t = x * S4(1.44269504f); t += PICK((i4)(t > S4(0.f)), S4(.5f), S4(-.5f)); i4 k = __builtin_convertvector(t, i4); v4 f = __builtin_convertvector(k, v4);
  v4 r = x - f * S4(.693359375f) + f * S4(2.12194440e-4f);
  v4 p = S4(1.f) + r * (S4(1.f) + r * (S4(.5f) + r * (S4(1.f / 6) + r * (S4(1.f / 24) + r * (S4(1.f / 120) + r * S4(1.f / 720))))));
  return p * (v4)((k + (i4){127, 127, 127, 127}) << 23);
}
// 3 x 3 convolution with zeros around the edge, four output channels at a time. x: ci pictures of n x n.
static void conv(const float *x, int ci, int co, int n, float *y) {
  const int P = n + 4; // one zero all round, and two spare on the right
  for (int c = 0; c < ci; c++) { float *d = pad + c * P * (n + 2); for (int i = 0; i < P; i++) d[i] = d[(n + 1) * P + i] = 0; for (int r = 0; r < n; r++) { float *e = d + (r + 1) * P; e[0] = 0; for (int i = 0; i < n; i += 4) ST(e + 1 + i, LD(x + (c * n + r) * n + i)); e[n + 1] = e[n + 2] = e[n + 3] = 0; } }
  const float *bias = w + co * ci * 9;
  for (int o = 0; o < co; o += 4) {
    for (int c = 0; c < ci; c++) for (int t = 0; t < 9; t++) for (int q = 0; q < 4; q++) packed[(c * 9 + t) * 4 + q] = w[((o + q) * ci + c) * 9 + t];
    for (int r = 0; r < n; r++) for (int i = 0; i < n; i += 4) {
      v4 s0 = S4(bias[o]), s1 = S4(bias[o + 1]), s2 = S4(bias[o + 2]), s3 = S4(bias[o + 3]); const float *k = packed, *p = pad + r * P + i;
      for (int c = 0; c < ci; c++, p += P * (n + 2)) for (int j = 0; j < 3; j++) for (int t = 0; t < 3; t++, k += 4) { v4 z = LD(p + j * P + t); s0 += z * S4(k[0]); s1 += z * S4(k[1]); s2 += z * S4(k[2]); s3 += z * S4(k[3]); }
      float *d = y + (o * n + r) * n + i; int m = n * n; ST(d, s0); ST(d + m, s1); ST(d + 2 * m, s2); ST(d + 3 * m, s3);
    }
  }
  w = bias + co;
}
// group normalisation (8 groups), then x * sigmoid(x)
static void norm(float *x, int c, int n) {
  int g = c / 8, m = n * n; const float *scale = w, *shift = w + c; w += 2 * c;
  for (int k = 0; k < 8; k++) {
    float *p = x + k * g * m; double s = 0, q = 0;
    for (int r = 0; r < g * n; r++) { v4 a1 = S4(0.f), a2 = S4(0.f); for (int i = 0; i < n; i += 4) { v4 v = LD(p + r * n + i); a1 += v; a2 += v * v; } s += a1[0] + a1[1] + a1[2] + a1[3]; q += a2[0] + a2[1] + a2[2] + a2[3]; }
    double t = g * m, mean = s / t; float inv = 1.f / __builtin_sqrtf((float)(q / t - mean * mean) + 1e-5f), mu = mean;
    for (int j = 0; j < g; j++) { v4 u = S4(scale[k * g + j] * inv), v = S4(shift[k * g + j] - mu * scale[k * g + j] * inv); float *d = p + j * m; for (int i = 0; i < m; i += 4) { v4 z = LD(d + i) * u + v; ST(d + i, z / (S4(1.f) + expv(-z))); } }
  }
}
static float tmp[128 * 24 * 24 + 96 * N * N];
static void block(const float *x, int ci, int co, int n, float *y) { conv(x, ci, co, n, tmp); norm(tmp, co, n); conv(tmp, co, co, n, y); norm(y, co, n); }
static void half(const float *x, int c, int n, float *y) { int h = n / 2; for (int k = 0; k < c; k++) for (int r = 0; r < h; r++) for (int i = 0; i < h; i++) { const float *p = x + (k * n + 2 * r) * n + 2 * i; y[(k * h + r) * h + i] = .25f * (p[0] + p[1] + p[n] + p[n + 1]); } }
static void twice(const float *x, int c, int n, float *y) { // bilinear, edges repeated
  int m = 2 * n;
  for (int k = 0; k < c; k++) for (int r = 0; r < m; r++) { int r0 = (r - 1) >> 1, r1 = r0 + 1; float f = r & 1 ? .25f : .75f; if (r0 < 0) r0 = 0; if (r1 > n - 1) r1 = n - 1; const float *p = x + (k * n + r0) * n, *q = x + (k * n + r1) * n; float *d = y + (k * m + r) * m;
    for (int i = 0; i < m; i++) { int c0 = (i - 1) >> 1, c1 = c0 + 1; float g = i & 1 ? .25f : .75f; if (c0 < 0) c0 = 0; if (c1 > n - 1) c1 = n - 1; d[i] = (p[c0] * (1 - g) + p[c1] * g) * (1 - f) + (q[c0] * (1 - g) + q[c1] * g) * f; } }
}
static void join(const float *s, int c, int n, float *y) { for (int i = 0; i < c * n * n; i += 4) ST(y + i, LD(s + i)); }
E("run") void run(void) {
  w = weights;
  block(in, 12, 32, 160, skip0); half(skip0, 32, 160, a);
  block(a, 32, 64, 80, skip1); half(skip1, 64, 80, a);
  block(a, 64, 96, 40, skip2); half(skip2, 96, 40, a);
  block(a, 96, 128, 20, skip3); half(skip3, 128, 20, a);
  block(a, 128, 128, 10, b);
  twice(b, 128, 10, a); join(skip3, 128, 20, a + 128 * 400); block(a, 256, 128, 20, b);
  twice(b, 128, 20, a); join(skip2, 96, 40, a + 128 * 1600); block(a, 224, 96, 40, b);
  twice(b, 96, 40, a); join(skip1, 64, 80, a + 96 * 6400); block(a, 160, 64, 80, b);
  twice(b, 64, 80, a); join(skip0, 32, 160, a + 64 * 25600); block(a, 96, 32, 160, b);
  for (int o = 0; o < 24; o++) { for (int i = 0; i < 25600; i += 4) { v4 s = S4(w[24 * 32 + o]); for (int c = 0; c < 32; c++) s += LD(b + c * 25600 + i) * S4(w[o * 32 + c]); ST(out + o * 25600 + i, s); } }
}
