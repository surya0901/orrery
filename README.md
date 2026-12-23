# Orrery

**[Live demo](https://surya0901.github.io/orrery/)**

The solar system on any date from 1900 to 2050. Drag to look around, click a planet to fly to it, or open the page in a VR headset and stand over it like a model on a table.

![A line from Earth passing through Jupiter and Saturn on 21 December 2020](docs/conjunction.jpg)

```
npm install
npm run dev
npm test
```

This started from the [Codédex solar system tutorial](https://www.codedex.io/projects/create-a-vr-solar-system-with-a-frame), which uses A-Frame to put planets on circles that turn at made up speeds. Here every planet is where it really is on the date shown.

## Where the planets come from

An orbit is an ellipse described by six numbers. JPL publishes them for each planet, along with how fast they drift. [`src/kepler.js`](src/kepler.js) turns a date into a position in three steps:

1. Work out how far round its lap the planet would be if it moved at a steady speed.
2. Planets do not move at a steady speed. They hurry near the Sun and dawdle far from it. Kepler's equation, `M = E - e sin E`, connects the steady angle to the real one, but it cannot be rearranged to give `E`. Newton's method finds it in three or four guesses.
3. Tilt and turn the ellipse into place.

The tests compare the result with [astronomy-engine](https://github.com/cosinekitty/astronomy), a library accurate to about an arcminute, across all 151 years. The worst error is 0.2 degrees, for Saturn. They also check every claim the page makes about a date: Jupiter and Saturn a tenth of a degree apart in 2020, Venus in front of the Sun in 2012, five planets inside 10 degrees in 2040.

Each planet also leans the way it really does, using the pole directions agreed by the IAU. That is enough for Saturn's rings to open and close on their own. The tests find them edge on in March 2025, which is when they disappeared from telescopes.

![Saturn, with its shadow falling across the rings](docs/saturn.jpg)

## What is not to scale

- **Distance.** With real spacing, Mercury sits on top of the Sun once Neptune fits on the screen. Distances are raised to the power 0.56, which pulls the far planets in but keeps every direction true, so planets that line up in the sky line up here. **True distances** switches the squeeze off.
- **Size.** Planets are far too big, or they would be invisible. They are in the right order.
- **Light.** It does not fade with distance. If it did, Neptune would get 1/900 of the light Earth does.
- **Spin.** A day would be a blur at this speed, so planets turn slowly, in the right direction.
- **Surfaces.** Painted by [`scripts/paint.js`](scripts/paint.js) with noise. Earth's coastlines are real, from Natural Earth. No other crater or cloud is. The stars are not a star map.

## How the scene is built

A-Frame gives a page VR, controllers and a render loop. Everything specific lives in three components: `solar-system` owns the date and places everything, `orbit-view` is the camera, and `star-field` is the background.

- **Orbit lines** are drawn once. Each point stores the moment in the lap when the planet passes it, and the shader compares that with now to make the bright trail. Nothing is rebuilt as time runs.
- **The rings' shadow** is worked out per pixel: if a point is on the far side of the planet from the Sun, and closer to the line through both than the planet's radius, it is dark.
- **Small planets are easy to click** because the pointer hits an invisible ball around each one, not the planet itself.

In a headset, point and pull the trigger to pick a planet, push the stick sideways to run time forwards or back, and squeeze to pause. This has been tested with Meta's WebXR emulator, not yet on a real headset.
