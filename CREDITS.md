# Credits

Everything here that I didn't make, where it came from, and what's allowed.

## The city

The ground, the roofs and the trees are a laser survey of Washington by the U.S. Geological Survey, `USGS_LPC_MD_VA_Sandy_NCR_2014_LAS_2015`, part of its 3D Elevation Program. A plane recorded all of it in under an hour on the morning of April 24, 2014. It's in the public domain. I thinned it out, sorted it into ground, buildings, trees and water, and packed it small enough to send to a phone.

## What's filled in

A plane looks down, so the survey has roofs and lawns and almost no walls. These parts are drawn from numbers and not from the survey:

- The walls, columns, stairs and dome of the Capitol, the Supreme Court, the National Archives, the Lincoln Memorial and the Washington Monument. Outlines, floors and roof heights were read off the survey. Column counts and sizes are the published ones below. Window spacing, moldings, the statues and the seated Lincoln are simplified.
- The walls and windows of the other buildings. Their outlines and heights come from the survey. The windows are made up.
- The lights. Nobody measured how bright a building is at night.
- The fifty flags around the Washington Monument. The survey caught 45 of the poles in a ring, evenly spaced, with gaps for five more, so they stand where they really stand. The wind isn't real.

Where the sizes come from:

- [Lincoln Memorial Building Statistics](https://www.nps.gov/linc/learn/historyculture/lincoln-memorial-building-statistics.htm), National Park Service
- [Washington Monument, frequently asked questions](https://www.nps.gov/wamo/faqs.htm), National Park Service
- [The National Archives Building](https://www.archives.gov/about/history/building.html), National Archives
- [Exterior of the Supreme Court Building](https://www.supremecourt.gov/visiting/pdf/Exterior_Brochure_Web_FINAL_March_2025.pdf), Supreme Court of the United States
- [Supreme Court Building](https://www.aoc.gov/capitol-buildings/supreme-court-building) and [Capitol Dome](https://www.aoc.gov/explore-capitol-campus/buildings-grounds/capitol-building/capitol-dome), Architect of the Capitol
- [Historic American Buildings Survey](https://www.loc.gov/item/dc0472), Library of Congress

## The flag

Its proportions are the ones in [Executive Order 10834](https://www.archives.gov/federal-register/codification/executive-order/10834.html), and its colors are the screen values in the State Department's flag guide. The numbers are in `assets/js/flag.js`.

## The letters

Alegreya Sans by Juan Pablo del Peral, Huerta Tipográfica. SIL Open Font License 1.1, in `assets/fonts/LICENSE.txt`.

## Code

Nothing from anybody else runs on the page. The tools that prepared the survey open its files with `copc` (MIT License) and `laz-perf` (Apache License 2.0). They ran once on my computer and aren't part of the site.
