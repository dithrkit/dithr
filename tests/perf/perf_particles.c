/**
 * \file            perf_particles.c
 * \brief           Particle pool benchmarks: bursts into an empty and a busy pool
 */

#include "particles.h"
#include "perf_harness.h"

#include <string.h>

int main(void)
{
    dtr_particles_t     *pool = dtr_particles_create();
    dtr_particle_spawn_t spawn;

    memset(&spawn, 0, sizeof(spawn));
    spawn.life = 100.0f;
    spawn.size = 1;
    DTR_PERF_BEGIN("particles");

    // One burst that fills the pool: each emit has to find the next free slot
    DTR_BENCH("emit to fill the pool", 2000, 20, {
        dtr_particles_clear(pool);
        for (int32_t i = 0; i < CONSOLE_MAX_PARTICLES; ++i) {
            (void)dtr_particles_emit(pool, &spawn);
        }
    });

    // 16 more into a pool that is already three quarters full
    DTR_BENCH("emit 16 into a 3/4 full pool", 2000, 20, {
        dtr_particles_clear(pool);
        for (int32_t i = 0; i < CONSOLE_MAX_PARTICLES * 3 / 4 + 16; ++i) {
            (void)dtr_particles_emit(pool, &spawn);
        }
    });

    // A full pool turns every emit away
    DTR_BENCH("emit x1024 into a full pool", 2000, 20, {
        for (int32_t i = 0; i < 1024; ++i) {
            (void)dtr_particles_emit(pool, &spawn);
        }
    });

    DTR_BENCH("tick a full pool", 2000, 20, { dtr_particles_tick(pool, 0.0001f); });

    dtr_particles_destroy(pool);
    DTR_PERF_END();
}
