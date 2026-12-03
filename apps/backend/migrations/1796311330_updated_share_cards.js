/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const collection = app.findCollectionByNameOrId("pbc_2103285604")

  // update collection data
  unmarshal({
    "listRule": "(event.status = \"published\" || event.status = \"archived\")",
    "viewRule": "(event.status = \"published\" || event.status = \"archived\")"
  }, collection)

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("pbc_2103285604")

  // update collection data
  unmarshal({
    "listRule": "event.status = \"published\" || event.status = \"archived\"",
    "viewRule": "event.status = \"published\" || event.status = \"archived\""
  }, collection)

  return app.save(collection)
})
