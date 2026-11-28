# Smart Traffic Light Control — 5-Minute Demo Guide

## Before you start (checklist)

- `npm run dev`, open http://localhost:5173, hard-refresh (`Ctrl + Shift + R`).
- Simulation tab, **Adaptive**, **Clear**, **Normal Traffic**, seed **42**, sensors on.
- Full-screen the browser. Close other tabs (the 3D view uses the GPU).
- Optional: click **Run & compare** on each scenario in **Scenario Testing**
  beforehand so the results are already on screen.

## Timeline

| Time | Section |
|---|---|
| 0:00–0:30 | Problem and goal |
| 0:30–1:00 | Tools and architecture |
| 1:00–4:00 | Live demo |
| 4:00–4:40 | Results |
| 4:40–5:00 | Wrap-up |

## 1. Problem and goal (0:00–0:30)

- Fixed-timer lights ignore real demand, so cars wait at empty intersections.
- We built a simulation that compares a **fixed-time** controller with an
  **adaptive, rule-based** controller driven by virtual sensors.
- Both run on identical, seeded traffic, so the comparison is fair and repeatable.

## 2. Tools and architecture (0:30–1:00)

- **React + Vite**: UI and build. **Tailwind**: styling. **Recharts**: charts.
- **Three.js + React Three Fiber**: 3D intersection. Falls back to 2D canvas.
- **Vitest**: 318 automated tests (safety, adaptive logic, gridlock, 3D).
- **Kiro (AI IDE)**: spec-driven development (requirements → design → tasks)
  for the lane arrows and the 3D upgrade.
- Design: UI never holds simulation logic. Engine → sensors → controller →
  signal → vehicles, one direction (show **System Architecture** tab if asked).

## 3. Live demo (1:00–4:00)

1. **Start, adaptive mode (30 s).** Press Start. Point out:
   - Two lanes per approach, US drive-on-the-right, lane arrows.
   - Left turns from the inner lane yield to oncoming traffic; right turns from
     the outer lane. No turn on red.
   - Top-left HUD: active phase, stage, countdown.
   - Signal sequence is always green → yellow → all-red → next green.
2. **Hotspot sensors (30 s).** Point at the shaded zones before each stop line.
   - A car stopped in a red approach's hotspot, with the green road empty, ends
     the green early. Watch "Hotspot releases" and "Idle green saved" in Live Metrics.
3. **Emergency vehicle (30 s).** Click **Emergency → East** (pick a road on red).
   - It rides the lane line, cars ahead slow down, and its road gets green
     through a safe yellow and all-red. No conflicting greens.
4. **Weather (30 s).** Switch to **Fog**.
   - Cars slow down; yellow and all-red get longer; adaptive greens get longer.
   - "Proceed with caution" banner and flashing amber roadside signs appear.
5. **Signal failure (30 s).** Tick **Simulate signal failure**.
   - All lights flash red; the intersection runs as an all-way stop.
   - Each car stops, then cars go in the order they stopped; ties yield right.
   - Untick to restore normal control.
6. **Fixed vs adaptive (30 s).** Switch to **Fixed-Time** and compare queues
   in Live Metrics and the charts below. Switching mode resets the run.

## 4. Results (4:00–4:40)

Open **Scenario Testing** and click **Run & compare** on **Normal** or
**Rush-Hour**. Both controllers get the same seed and traffic. Measured on this
build (lower wait and queue are better):

| Scenario | Avg wait fixed → adaptive | Avg queue | Throughput |
|---|---|---|---|
| Normal | 9.8 s → 4.4 s (**−55%**) | −55% | +3% |
| Rush hour | 18.6 s → 14.2 s (**−24%**) | −42% | +13% |
| Low traffic | 7.1 s → 4.1 s (**−43%**) | −55% | +11% |
| Heavy rain | 11.2 s → 9.4 s (**−16%**) | −19% | +6% |
| Emergency | 10.4 s → 6.5 s (**−38%**) | −40% | +1% |

Key line: *adaptive cut average waiting time by 16–55% in every scenario,
without ever giving conflicting greens.*

## 5. Wrap-up (4:40–5:00)

- Adaptive control helps most in normal and light traffic (−43% to −55% wait).
  Gains shrink in rush hour and heavy rain, where the road is near capacity.
- Safety is enforced by one shared signal model and tested automatically.
- Limitations: single intersection, no protected left-turn arrow, simplified
  weather. Next steps: protected left phase, multi-intersection coordination.

## Likely questions

- **How does adaptive decide green time?**
  `clamp(12 + 2.2 × queue + 0.25 × avgWait, 10 s, 60 s)`, plus hysteresis,
  anti-starvation (90 s), hotspot early release, and weather scaling.
- **How do you guarantee safety?** North-South and East-West are the only
  phases; every change passes through yellow and all-red; an intersection
  manager keeps conflicting roads out of the box. Covered by tests.
- **Why not flashing red in fog?** Flashing red means signal failure in the US.
  Fog keeps signal control with longer timings and a caution warning.
- **Is it reproducible?** Yes. Same seed and inputs give the same run.
- **Are the numbers real?** Yes. They come from simulated events, not
  hardcoded values, and are shown even where adaptive does worse.
