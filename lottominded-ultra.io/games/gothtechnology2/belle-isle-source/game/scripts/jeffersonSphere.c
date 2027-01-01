// Regenerate with node scripts/generate-jefferson-sphere.mjs using Zig 0.13.0.
// Match Three r185's Vector4 bind, four bone weights, Vector3 inverse and
// Sphere.expandByPoint in order. Each block resumes the preceding sphere.
typedef double Matrix[16];
double sphere[4]; // x, y, z and radius. Negative radius means empty.
Matrix bind, inverse, palette[256];
float positions[BLOCK][3], weights[BLOCK][4];
unsigned char indices[BLOCK][4];

static inline double row(const Matrix m, unsigned i, double x, double y, double z, double w) {
    return m[i]*x + m[i+4]*y + m[i+8]*z + m[i+12]*w;
}

int extend(unsigned count, unsigned bones) {
    if (count > BLOCK || bones > 256) return 0;
    double cx = sphere[0], cy = sphere[1], cz = sphere[2], r = sphere[3];
    for (unsigned i = 0; i < count; ++i) {
        double x = positions[i][0], y = positions[i][1], z = positions[i][2];
        double bx = row(bind, 0, x, y, z, 1), by = row(bind, 1, x, y, z, 1);
        double bz = row(bind, 2, x, y, z, 1), bw = row(bind, 3, x, y, z, 1);
        double sx = 0, sy = 0, sz = 0;
        for (unsigned j = 0; j < 4; ++j) {
            double weight = weights[i][j];
            if (weight == 0) continue;
            unsigned index = indices[i][j];
            if (index >= bones) return 0;
            sx += row(palette[index], 0, bx, by, bz, bw) * weight;
            sy += row(palette[index], 1, bx, by, bz, bw) * weight;
            sz += row(palette[index], 2, bx, by, bz, bw) * weight;
        }
        double w = 1 / row(inverse, 3, sx, sy, sz, 1);
        double px = row(inverse, 0, sx, sy, sz, 1) * w;
        double py = row(inverse, 1, sx, sy, sz, 1) * w;
        double pz = row(inverse, 2, sx, sy, sz, 1) * w;
        if (r < 0) {
            cx = px; cy = py; cz = pz; r = 0;
            continue;
        }
        double dx = px - cx, dy = py - cy, dz = pz - cz;
        double squared = dx*dx + dy*dy + dz*dz;
        if (squared > r*r) {
            double length = __builtin_sqrt(squared);
            double delta = (length - r) * 0.5, factor = delta / length;
            cx += dx * factor; cy += dy * factor; cz += dz * factor;
            r += delta;
        }
    }
    sphere[0] = cx; sphere[1] = cy; sphere[2] = cz; sphere[3] = r;
    return 1;
}
