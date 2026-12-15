/// <reference path="../pb_data/types.d.ts" />

// Team documents (M1-13): the server records who uploaded a document and, since M13-10, checks
// the file against its kind (hooks/lib/teams.js documentProblem).

onRecordCreateRequest((e) => {
  const auth = e.auth
  e.record.set('uploaded_by', auth && !auth.isSuperuser() ? auth.id : '')
  require(`${__hooks}/lib/teams.js`).checkDocument(e.record)
  e.next()
}, 'team_documents')

onRecordUpdateRequest((e) => {
  require(`${__hooks}/lib/teams.js`).checkDocument(e.record)
  e.next()
}, 'team_documents')
