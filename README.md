# Living Room Links

Augmented reality mini golf that turns any room into a course. It maps your floor and furniture, then designs up to six holes to fit.

## How the room shapes the course

| In your room | On the course |
| --- | --- |
| The longest clear floor | A long straight with a windmill |
| A gap between two things | A gate in the gap |
| Something to go around | A course that bends around it |
| A coffee table or other low top | A tee on top, with a drop to the floor |
| A rug | A different surface where the rug is |
| The side of a sofa or wall | A run beside it, guarded by a robot vacuum |
| Turning the lights off | Everything glows, and fireflies show the way to the cup |

Colours nearby pick the surface. Brown makes slow sand, red makes fast lava, blue makes a river that flows to the cup, green makes a bumpy meadow, dark makes space where the cup pulls the ball in, and pale makes slippery ice.

Moved something? Tap **Scan again** and the holes you have left are redesigned.

## Play

- **Your own room:** open the site in Chrome on an Android phone that supports AR. Phones with depth sensing map the room best. Others still work, but may miss furniture.
- **Practice rooms:** any device. Drag the furniture and the course changes around it.

Pull back and let go to putt. On a keyboard, aim with the arrow keys and putt with Space.

Clear the floor, play with a grown-up nearby, and look up when you walk.

## Privacy

No accounts, ads, analytics or outside services. The camera picture is shrunk to a few pixels on the phone to read colours, then thrown away. Nothing is saved or sent.

## Tests and publishing

```
npm install
npx playwright install chromium
npm test        # course design, then full playthroughs
npm start       # play at http://localhost:8080
```

The tests design courses for tidy, tiny and cluttered rooms, and a robot player has to finish every hole. They then play the game in a browser, including AR on a pretend phone that scans a pretend room.

Every change to `main` runs the tests. The site updates only if they pass. In the repository's settings, set Pages to publish from GitHub Actions.

## Files

- `js/room-map.js`: the map of floor, furniture, heights and colours
- `js/course.js`: designs the holes from that map
- `js/physics.js`: how the ball rolls, bounces and drops
- `js/ar.js`: depth, light, colour and floor tracking
- `js/rooms.js`: the practice rooms
- `js/world.js`: everything drawn in 3D
- `js/main.js`: the flow of a game
- `js/vendor/three.js`: three.js 0.186.1, MIT licence
- `fonts/`: Bowlby One and Karla, both under the SIL Open Font License
