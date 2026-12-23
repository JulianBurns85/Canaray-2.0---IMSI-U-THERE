import { emptyBaseline, isKnownCell } from "./engine/baseline";
import type { Place, PlaceBook, Snapshot } from "./engine/types";

export function emptyPlaceBook(): PlaceBook {
  const home: Place = { id: "home", name: "Home lab", baseline: emptyBaseline(), labLoaded: false };
  return { places: [home], activePlaceId: home.id, travelMode: false };
}

export function activePlace(book: PlaceBook): Place {
  return book.places.find((place) => place.id === book.activePlaceId) ?? book.places[0];
}

export function placeOverlap(place: Place, snapshot: Snapshot): number {
  if (!place.baseline.ready) return 0;
  return snapshot.cells.filter((cell) => isKnownCell(place.baseline, cell)).length;
}

export function resolvePlace(book: PlaceBook, snapshot: Snapshot): PlaceBook {
  const ranked = book.places
    .filter((place) => place.baseline.ready)
    .map((place) => ({ place, overlap: placeOverlap(place, snapshot) }))
    .sort((a, b) => b.overlap - a.overlap);
  const best = ranked[0];
  if (best && best.overlap > 0) {
    if (best.place.id === book.activePlaceId) return book;
    return { ...book, activePlaceId: best.place.id };
  }

  const active = activePlace(book);
  if (!active.baseline.ready) return book;

  if (!book.travelMode) return book;

  const unfinished = book.places.find((place) => !place.baseline.ready);
  if (unfinished) {
    if (unfinished.id === book.activePlaceId) return book;
    return { ...book, activePlaceId: unfinished.id };
  }

  const place: Place = {
    id: `place-${book.places.length + 1}`,
    name: `Place ${book.places.length + 1}`,
    baseline: emptyBaseline(),
  };
  return {
    ...book,
    places: [...book.places, place],
    activePlaceId: place.id,
  };
}

export function replaceActiveBaseline(book: PlaceBook, baseline: Place["baseline"]): PlaceBook {
  return {
    ...book,
    places: book.places.map((place) =>
      place.id === book.activePlaceId ? { ...place, baseline } : place,
    ),
  };
}

export function setHomeLabLoaded(book: PlaceBook, labLoaded: boolean): PlaceBook {
  return {
    ...book,
    places: book.places.map((place) => (place.id === "home" ? { ...place, labLoaded } : place)),
  };
}
