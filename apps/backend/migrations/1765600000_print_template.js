/// <reference path="../pb_data/types.d.ts" />

// Custom print template of an event: an HTML/CSS page the print center fills per team
// ({{team.name}}, …). Hidden: read through GET /api/events/{id}/print and written through
// PUT /api/events/{id}/print-template (hooks/print.pb.js), so event lists stay small. Carried in
// event templates (hooks/lib/templates.js, event.print_template).

migrate(
  (app) => {
    const events = app.findCollectionByNameOrId('events')
    events.fields.add(new TextField({ name: 'print_template', hidden: true, max: 200000 }))
    app.save(events)
  },
  (app) => {
    const events = app.findCollectionByNameOrId('events')
    events.fields.removeByName('print_template')
    app.save(events)
  },
)
