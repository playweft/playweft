# Game lists and collection import links

The homepage displays one flat **Library** grid. A collection is only a JSON document for batch
import. It is not a persistent container: there are no collection names, memberships, management
screens, or game sorting controls. The existing favorites shelf keeps its original behavior.

## Import links

A third-party website or GitHub README can link to:

```text
https://play.example.com/?collection=https%3A%2F%2Fcatalog.example.com%2Fgames.json
```

Use the target Playweft deployment's origin. Encode the full list URL with `URLSearchParams` or
`encodeURIComponent`, including query parameters. Only the platform root accepts `collection`;
it takes precedence over a simultaneous `game` parameter. Pasting a same-origin import link into
the search field also opens its preview. No separate import button appears on the homepage.

Opening the link shows an **Add games** dialog with the source hostname and the same game tiles
used in the library. The preview is not interactive and has no checkboxes. It does not launch games
or persist anything until the user confirms. **Add games** adds all successfully loaded games once
loading finishes. New additions appear first in the file's order; locally added duplicates are
skipped without moving existing entries. The button label stays the same even for duplicates.
After saving, the dialog animates closed and a toast reports the number of newly added games
(zero if all games were already present). Canceling also animates closed. Either action replaces
the URL with `/` so refresh does not repeat the import.

A game currently shown as a preset can still be explicitly added. Its local copy then survives if
the platform removes it from the default list. Explicitly adding a hidden game removes its hidden
record. Reopening an import link fetches the document again and allows newly available games to be
added; the source URL and collection grouping are not stored.

The document retains the existing array format:

```json
[
  { "manifestUrl": "./sudoku/playweft.json" },
  { "manifestUrl": "./mahjong/playweft.json" },
  { "listUrl": "./more-games.json" }
]
```

Use HTTPS, with HTTP allowed for localhost development. Credentials in URLs are rejected. List
requests omit cookies and credentials. JSON files and game manifests must allow cross-origin reads
by the platform. Relative entries resolve against the containing list's final response URL. Names
and icons come from each game's manifest; previewing never creates game iframes.

Resolution displays successful entries progressively in source order and deduplicates by resolved
manifest ID. Users can add the available games after partial failures or retry. Resolution limits
nested lists (16), nesting (4 levels), entries and manifests (512), manifest concurrency (8), and individual JSON
files (256 KiB). List requests time out after 8 seconds; queued manifest work stops starting after
30 seconds. Closing a preview prevents late responses from modifying local data.

## Dynamic preinstalled games

`site.config`'s `featuredGames` supplies the dynamic preinstalled list. It is loaded and displayed
without initializing or writing a local game list. Platform additions and removals follow current
configuration, while user-hidden IDs remain hidden across refreshes and deployments.

The display sequence is the locally added games followed by non-hidden preset games, deduplicated
by `manifestId`. Source order is preserved. No game drag sorting is provided.

**Delete** removes the local copy, if any, and remembers the ID as hidden. This prevents a
preinstalled duplicate from reappearing immediately. It also keeps a previously removed game hidden
if the platform adds that ID to its preset list later. Game saves, favorites, and history retain
their separate stores and are not cleared by this action.

Settings contains **Restore preinstalled games**. After confirmation it loads the current preset
list and clears only matching hidden IDs. It neither rewrites local additions nor clears hidden
records for unrelated games. Failed loading or saving leaves the user's data intact. Opening a
known local game may refresh its stored metadata, without adding entries or changing visibility.

## Storage and caching

The `playweft:library:v1` key stores only user choices:

```ts
interface StoredLibrary {
  addedGames: DiscoveredGame[];
  hiddenGameIds: string[];
}
```

`DiscoveredGame` is the existing validated game metadata format. Array order controls the order of
local additions; game identities use resolved `manifestId`, not names or collection URLs. A single
write commits additions and hidden records together. Storage failures are reported rather than
claiming success, and open tabs observe updates. Invalid records are not silently overwritten.

A missing storage key and an empty record both mean no local additions or exclusions. There is no
first-run initialization flag. Dynamic preset data is not copied into this record. Up to 2048 local
additions and 4096 hidden IDs can be stored, subject to browser storage availability.

Network caches continue following the existing app loading policy. In particular, cache-disabled
mode does not save network response caches but still remembers user additions and removals;
local-only mode uses cached lists and manifests. Network failures do not remove local additions.
Clearing site data removes user choices; clearing app caches does not. The existing favorites,
recent history, and game storage protocols are unchanged.
