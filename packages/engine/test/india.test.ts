import { describe, expect, it } from 'vitest';
import { inIndia } from '../src/personal.ts';

describe('India only', () => {
  it.each([['Attari', 31.601, 74.61], ['Srinagar', 34.08, 74.8], ['Leh', 34.15, 77.58], ['Agartala', 23.83, 91.28], ['Kanyakumari', 8.08, 77.55], ['Port Blair', 11.62, 92.73], ['Kavaratti', 10.57, 72.64], ['Dwarka', 22.24, 68.97], ['Siliguri', 26.72, 88.43], ['Kibithu', 28.28, 97.01], ['Mumbai', 19.07, 72.87], ['New Delhi', 28.61, 77.21]])('accepts %s', (_, lat, lon) => expect(inIndia({ lat, lon })).toBe(true));
  it.each([['Lahore', 31.55, 74.35], ['Kathmandu', 27.71, 85.32], ['Dhaka', 23.81, 90.41], ['Colombo', 6.93, 79.86], ['Thimphu', 27.47, 89.64], ['Paris', 48.86, 2.35], ['nothing', NaN, NaN]])('refuses %s', (_, lat, lon) => expect(inIndia({ lat, lon })).toBe(false));
});
