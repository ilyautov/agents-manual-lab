import { backoff, CircuitBreaker, fullJitter, herdPeak, simulateOutage } from './retry.ts';
import { mulberry32 } from './util.ts';
console.log('backoff:    ', backoff(6, 200, 5000).join(', '));
console.log('full jitter (seed 42):', fullJitter(6, 200, 5000, mulberry32(42)).join(', '));
const peak = herdPeak(1000, 5, 200, 5000, 10, false);
const spread = herdPeak(1000, 5, 200, 5000, 10, true, 9);
console.log(`Пик в окне 10 мс для 1000 клиентов без jitter ${peak}, с jitter (seed 9) ${spread}`);
console.log('Авария (60 с), без выключателя:', simulateOutage({ downMs: 60000, durationMs: 120000, attempts: 3 }));
console.log('Авария (60 с), с выключателем:', simulateOutage({ downMs: 60000, durationMs: 120000, attempts: 3, breaker: new CircuitBreaker(5, 10000) }));
