# things i've watched

A personal film archive: a film reel that lays your stills on the floor, and a
mind map of genres and subgenres.

## Run it

The page reads `data/films.json`, which browsers block when you open
`index.html` straight from disk. Start a tiny local server in this folder:

```
python3 -m http.server 8000
```

then open http://localhost:8000.

## Add a film

1. Put a still in `images/stills/` (landscape, about 3:2; it is centre cropped).
2. Optionally put a poster in `images/posters/` (portrait, 2:3).
3. Add a line to `data/films.json`:

```json
{"title": "Past Lives", "originalTitle": "", "year": 2023, "genre": "Romance & comedy", "subgenre": "Bittersweet romance", "rating": null, "still": "images/stills/past-lives.jpg", "poster": "images/posters/past-lives.jpg"}
```

`originalTitle`, `still` and `poster` can be empty strings. Add `"rating": 4.5`
(your Letterboxd stars, 0.5 to 5) to show stars in the captions, or leave it
`null`. A film without a
still gets a coloured title card on the reel; one without a poster gets a
plain tile on the map. A new genre or subgenre appears on the map by itself
(hand placed positions for the current ones live at the top of `js/map.js`).

## Add a picture that isn't a film

Put it in `images/stills/` and add it to the `frames` list at the bottom of
`data/films.json`:

```json
{"still": "images/stills/my-photo.jpg"}
```

It shows up on the film roll between the films. Clicking it shows nothing,
and it stays off the map.

## Files

- `index.html` page markup
- `css/style.css` all styling
- `js/main.js` start up and page switching
- `js/reel.js` the 3D film reel (three.js)
- `js/map.js` the mind map and poster row
- `js/data.js` loads and checks `films.json`
- `js/vendor/three.module.min.js` three.js r160
