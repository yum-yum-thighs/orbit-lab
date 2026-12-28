# Orbit Lab — central-force simulation

[Open Orbit Lab](https://yum-yum-thighs.github.io/orbit-lab/)

Choose a preset or drag the orange mass to set the initial velocity. Use **Copy setup link** to share the initial conditions. The link opens paused at time zero.

A standalone browser laboratory for two interacting point masses. It includes drag-to-aim launching, mass/velocity/angle controls, Newtonian, harmonic, power-law and custom potentials, an effective-potential valley with a total-energy line, live energy and eccentricity/separation plots, and a complete mathematical derivation and field guide.

Run `node server.mjs` from this directory, then open http://127.0.0.1:4173. Run `node --test tests/physics.test.mjs` for numerical and analytical checks. The static app is entirely in `dist/`; no installation or build step is needed. The app uses local system fonts.

The model uses the exact reduced mass and reconstructs both bodies in a stationary center-of-mass frame. Velocity Verlet integrates the selected unsoftened potential. Gravity's conic and eccentricity are compared with the numerical state. Other potentials use radial eccentricity from the allowed turning-point interval. Custom potentials are parsed without eval and differentiated using dual numbers.

Simulation limits and numerical definitions are documented in the Derivation and Field guide views.

