# Requirements archive: milestones M0 – M11

> **Archived.** These are the full requirement tables, fixtures and test lists of milestones
> M0 – M11 as they were written and built. Requirement IDs (M2-F01, M3-T13, M10-18, …) and
> section numbers cited in code and specifications refer to this file. Status, open items and new
> milestones are tracked in the central [ROADMAP.md](../../ROADMAP.md).

**Document type:** Developer-ready implementation roadmap\
**Stack:** Vue 3, TypeScript, Vite, Tailwind CSS, PocketBase\
**Scope:** Multi-event, multi-category, multi-round World Robot Olympiad
competition management

## 1. Project organization

### Development principles

-   Every requirement receives a unique ID.
-   Every feature has explicit acceptance criteria.
-   Every acceptance criterion has at least one verifiable test.
-   Business logic has automated unit tests.
-   Critical workflows have integration and end-to-end tests.
-   Database changes include migration tests.
-   Completed features require documented evidence.
-   Scoring and ranking calculations are deterministic and explainable.
-   Historical results remain tied to the ruleset under which they were
    produced.

### Priority definitions

  Priority   Meaning
  ---------- ----------------------------------------
  P0         Essential for a functional competition
  P1         Required for production readiness
  P2         Important improvement
  P3         Optional future extension

### Milestones

  -----------------------------------------------------------------------
  Milestone         Name              Scope             Priority
  ----------------- ----------------- ----------------- -----------------
  M0                Project           Architecture,     P0
                    foundation        repository, CI    
                                      and development   
                                      environment       

  M1                Identity and      Users, roles,     P0
                    event management  events,           
                                      categories and    
                                      teams             

  M2                Configurable      Criteria, scoring P0
                    scoring engine    expressions and   
                                      calculation tests 

  M3                Rounds and        Aggregation,      P0
                    ranking engine    points/time       
                                      association and   
                                      tie-breaking      

  M4                Tables and        Time slots,       P0
                    scheduling        assignments and   
                                      conflict          
                                      detection         

  M5                Judge application Score entry,      P0
                                      stopwatch,        
                                      submission and    
                                      validation        

  M6                Live competition  Realtime results, P1
                                      public displays   
                                      and multi-day     
                                      operation         

  M7                Production        Emails, exports,  P1
                    readiness         security, backups 
                                      and deployment    

  M8                Prototype         Coach removal,    P1
                    feedback          judge invites,    
                                      role switch,      
                                      templates, board  

  M9                Competition       Mulligan runs,    P1
                    feedback          program check,    
                                      setup order,      
                                      SMTP OAuth        

  M10               Trial run         Judge workflow,   P1
                    feedback          robot and parts   
                                      check, planner,   
                                      board, printouts  

  M11               Event setup flow  Categories by     P1
                                      rounds grid,      
                                      direct links,     
                                      create and        
                                      publish rules     
  -----------------------------------------------------------------------

Milestones are dependency-oriented, not fixed calendar commitments. A
milestone is complete only when its exit criteria are satisfied.

------------------------------------------------------------------------

## 2. M0 --- Project foundation

**Priority:** P0\
**Objective:** Establish a maintainable application architecture and
repeatable development workflow.

### Tasks and acceptance criteria

  -----------------------------------------------------------------------
  ID                      Task                    Acceptance criteria
  ----------------------- ----------------------- -----------------------
  M0-01                   Initialize repository   Repository contains
                                                  frontend, backend
                                                  configuration and
                                                  documentation

  M0-02                   Configure Vue           Vue 3, TypeScript, Vite
                                                  and Tailwind compile
                                                  successfully

  M0-03                   Configure PocketBase    Backend starts
                                                  reproducibly and
                                                  database persists

  M0-04                   Configure environments  Development, test and
                                                  production
                                                  configurations are
                                                  separated

  M0-05                   Configure CI            Automated checks
                                                  execute on every pull
                                                  request

  M0-06                   Error handling          API and frontend errors
                                                  are handled
                                                  consistently

  M0-07                   Database migrations     Schema changes can be
                                                  applied to a fresh and
                                                  an existing database
  -----------------------------------------------------------------------

### Tests

  -----------------------------------------------------------------------
  Test ID                 Procedure               Expected result
  ----------------------- ----------------------- -----------------------
  M0-T01                  Clone repository and    Installation succeeds
                          install dependencies    

  M0-T02                  Start frontend and      Both services start
                          backend                 without errors

  M0-T03                  Build production        Build succeeds
                          frontend                

  M0-T04                  Apply migrations to an  All collections and
                          empty database          indexes exist

  M0-T05                  Restart backend         Previously stored data
                                                  remains

  M0-T06                  Introduce a TypeScript  CI fails
                          error                   

  M0-T07                  Run unit test suite     CI reports test results
  -----------------------------------------------------------------------

**Exit criteria:** All seven tests pass in CI. A new developer can start
the project using the documented instructions.

------------------------------------------------------------------------

## 3. M1 --- Identity, permissions and event management

**Priority:** P0\
**Objective:** Implement the core organizational structure of the
platform.

### Tasks and acceptance criteria

  -----------------------------------------------------------------------
  ID                      Feature                 Acceptance criteria
  ----------------------- ----------------------- -----------------------
  M1-01                   User registration       Users can register
                                                  using email and
                                                  password

  M1-02                   Email verification      Unverified accounts
                                                  cannot access protected
                                                  functionality

  M1-03                   Authentication          Users can log in and
                                                  log out

  M1-04                   Password reset          Password reset works
                                                  through email

  M1-05                   Role management         Users can have multiple
                                                  scoped roles

  M1-06                   Event management        Admin can create, edit
                                                  and archive events

  M1-07                   Competition days        Events support multiple
                                                  days

  M1-08                   Category management     Categories can be
                                                  created and assigned to
                                                  events

  M1-09                   Category templates      Existing category
                                                  configurations can be
                                                  copied

  M1-10                   Team registration       Coaches can create and
                                                  submit team
                                                  registrations

  M1-11                   Team approval           Admin can approve,
                                                  reject and edit
                                                  registrations

  M1-12                   Team import             Teams can be imported
                                                  using CSV

  M1-13                   Team documents          Event managers attach
                                                  files to a team; the
                                                  coach and event staff
                                                  can open them
  -----------------------------------------------------------------------

### Tests

  -----------------------------------------------------------------------
  Test ID                 Scenario                Expected result
  ----------------------- ----------------------- -----------------------
  M1-T01                  Register with valid     Account is created
                          credentials             

  M1-T02                  Register with an        Duplicate is rejected
                          existing email          

  M1-T03                  Log in with an invalid  Access is denied
                          password                

  M1-T04                  Access an admin route   API authorization
                          as a judge              denies access

  M1-T05                  Judge accesses another  Access is denied
                          event                   

  M1-T06                  Create an event with    Both days are stored
                          two days                correctly

  M1-T07                  Duplicate a category    Independent
                          template                configuration is
                                                  created

  M1-T08                  Submit team             Status changes to
                          registration            submitted

  M1-T09                  Reject team             Status changes to
                          registration            rejected

  M1-T10                  Import CSV with invalid Invalid records are
                          rows                    reported; valid rows
                                                  follow the defined
                                                  import policy

  M1-T11                  Coach accesses another  Access is denied
                          coach's team            

  M1-T12                  Archive an event        Historical records
                                                  remain accessible to
                                                  authorized users
  -----------------------------------------------------------------------

  M1-T13                  Manager uploads a team  Coach, judges and head
                          document                judges can open it;
                                                  other coaches and other
                                                  events' staff cannot

**Exit criteria:** Users with different roles can access only their
authorized event resources. The complete registration-to-approval
workflow works.

------------------------------------------------------------------------

## 4. M2 --- Configurable scoring engine

**Priority:** P0 --- critical business logic\
**Objective:** Implement a generic scoring engine that can represent
different WRO competition rules without changing application code.

### Tasks and acceptance criteria

  -----------------------------------------------------------------------
  ID                      Feature                 Acceptance criteria
  ----------------------- ----------------------- -----------------------
  M2-01                   Criterion definitions   Criteria have
                                                  configurable type,
                                                  limits and instructions

  M2-02                   Boolean criteria        Yes/no values calculate
                                                  correctly

  M2-03                   Numeric criteria        Integer and decimal
                                                  values are validated

  M2-04                   Selection criteria      Predefined options can
                                                  have individual point
                                                  values

  M2-05                   Exclusive groups        Only permitted
                                                  combinations can be
                                                  selected

  M2-06                   Additive groups         Values are summed
                                                  correctly

  M2-07                   Deduction criteria      Penalties reduce the
                                                  score correctly

  M2-08                   MAX groups              Highest eligible value
                                                  is selected

  M2-09                   MIN groups              Lowest eligible value
                                                  is selected

  M2-10                   Conditional criteria    Criteria activate only
                                                  when their conditions
                                                  are met

  M2-11                   Nested groups           Groups can contain
                                                  other groups

  M2-12                   Validation engine       Invalid scoring
                                                  configurations are
                                                  rejected

  M2-13                   Score explanation       Every result can be
                                                  traced to its source
                                                  criteria

  M2-14                   Configuration           Changes do not alter
                          versioning              finalized historical
                                                  results

  M2-15                   Visual rule builder     Administrators can
                                                  create and edit scoring
                                                  rulesets without
                                                  writing JSON
  -----------------------------------------------------------------------

M2-15 is **P2** and does not block the M2 exit criteria. The first
release edits rulesets as validated JSON with a live score sheet preview
(see ADR 0003). The visual builder edits the same ruleset format: adding,
removing, reordering and nesting criteria and groups, configuring
selection limits, clamps, deductions and conditions, with the same
validation messages and live preview. The JSON editor remains available.

### Mandatory scoring test fixtures

#### M2-F01 --- Additive scoring

Input:

-   Criterion A = 10
-   Criterion B = 15
-   Criterion C = 20

Expected result: **45 points**.

#### M2-F02 --- Mutually exclusive criteria

Options:

-   Option A = 10
-   Option B = 25

Expected results:

-   Selecting A produces 10.
-   Selecting B produces 25.
-   Selecting both is rejected.
-   A required group cannot be submitted empty.

#### M2-F03 --- Penalties

Input:

-   Base score = 50
-   Penalty A = 5
-   Penalty B = 10

Expected result: **35 points**.

#### M2-F04 --- Nested groups

``` text
Group A = ADD(10, 20) = 30
Group B = MAX(5, 15) = 15
Final   = ADD(Group A, Group B) = 45
```

Expected result: **45 points**.

#### M2-F05 --- Conditional bonus

``` text
Task completed = true
Bonus = 15
```

Expected result: 15 bonus points. When task completion is false, the
bonus is zero and the criterion is not eligible for selection.

### Additional tests

  -----------------------------------------------------------------------
  Test ID                 Scenario                Expected result
  ----------------------- ----------------------- -----------------------
  M2-T01                  Submit negative value   Rejected
                          to positive-only        
                          criterion               

  M2-T02                  Submit value above      Rejected
                          maximum                 

  M2-T03                  Submit decimal to       Rejected
                          integer criterion       

  M2-T04                  Select two exclusive    Rejected
                          options                 

  M2-T05                  Evaluate nested         Correct result
                          expression              

  M2-T06                  Evaluate empty optional Configured default
                          group                   behaviour

  M2-T07                  Evaluate negative final Follows category
                          score                   configuration

  M2-T08                  Reference nonexistent   Configuration rejected
                          criterion               

  M2-T09                  Create circular         Configuration rejected
                          expression reference    

  M2-T10                  Modify active template  Existing version
                                                  remains unchanged

  M2-T11                  Recalculate historical  Original ruleset is
                          score                   used

  M2-T12                  Evaluate identical      Identical result
                          input twice             

  M2-T13                  Build the example       Definition equals the
                          ruleset in the visual   JSON-authored ruleset
                          builder                 

  M2-T14                  Open an existing JSON   Ruleset round-trips
                          ruleset in the builder  without changes
                          and save                

  M2-T15                  Create a circular       Error is shown and
                          condition in the        publishing is blocked
                          builder                 
  -----------------------------------------------------------------------

**Exit criteria:** All fixtures and automated tests pass. The scoring
engine operates independently of Vue and PocketBase.

------------------------------------------------------------------------

## 5. M3 --- Rounds and ranking engine

**Priority:** P0 --- critical business logic\
**Objective:** Aggregate game results into round results and calculate
overall category rankings.

### Tasks and acceptance criteria

  -----------------------------------------------------------------------
  ID                      Feature                 Acceptance criteria
  ----------------------- ----------------------- -----------------------
  M3-01                   Round configuration     Arbitrary number of
                                                  rounds can be created

  M3-02                   Game-to-round           Games belong to exactly
                          relationship            one round

  M3-03                   Round result            Round results are
                          calculation             derived from game
                                                  scores

  M3-04                   ADD aggregation         Values are summed

  M3-05                   MAX aggregation         Highest value is
                                                  selected

  M3-06                   MIN aggregation         Lowest value is
                                                  selected

  M3-07                   DIFFERENCE aggregation  Operand order is
                                                  configurable

  M3-08                   BEST_BY                 Entire result is
                                                  selected based on one
                                                  field

  M3-09                   WORST_BY                Entire result is
                                                  selected based on one
                                                  field

  M3-10                   SUM_BEST_N              Best N results are
                                                  summed

  M3-11                   Points/time association Selected result retains
                                                  its original time

  M3-12                   Nested aggregation      Aggregations can
                                                  reference other
                                                  calculations

  M3-13                   Ranking calculation     Teams are sorted by
                                                  configured rules

  M3-14                   Tie-breaking            Multiple tie-breaking
                                                  rules are evaluated in
                                                  order

  M3-15                   Shared rankings         Equal teams can receive
                                                  equal ranks

  M3-16                   Calculation preview     Administrators can
                                                  inspect intermediate
                                                  results

  M3-17                   Ranking snapshots       Published results can
                                                  be preserved

  M3-18                   Visual aggregation      Administrators can
                          builder                 configure round
                                                  aggregation, tie-breaks
                                                  and ranking rules
                                                  without writing JSON
  -----------------------------------------------------------------------

M3-18 is **P2** and does not block the M3 exit criteria. Like M2-15, it
edits the same configuration format as the text editor, with identical
validation and a live calculation preview (M3-16).

### Mandatory ranking test fixtures

#### M3-F01 --- Addition

``` text
Round 1: 50 points
Round 2: 30 points
Round 3: 20 points
Aggregation: ADD
Expected: 100 points
```

#### M3-F02 --- Maximum

``` text
Round 1: 50 points
Round 2: 80 points
Round 3: 30 points
Aggregation: MAX
Expected: 80 points
```

#### M3-F03 --- Difference

``` text
Round 1: 80 points
Round 2: 30 points
Aggregation: DIFFERENCE(R1, R2)
Expected: 50 points
```

#### M3-F04 --- Best result with associated time

``` text
Round 1: 100 points / 120 seconds
Round 2:  80 points /  90 seconds
Round 3: 100 points / 110 seconds

Aggregation: BEST_BY(points)
Tie-break: LOWEST_TIME

Expected: 100 points / 110 seconds
```

The time must come from the selected round, not from an independently
calculated minimum.

#### M3-F05 --- Sum of best two rounds

``` text
Round 1: 100 points
Round 2:  80 points
Round 3:  60 points
Aggregation: SUM_BEST_N(2)
Expected: 180 points
```

#### M3-F06 --- Nested aggregation

``` text
Group A = MAX(100, 80) = 100
Group B = ADD(20, 30) = 50
Overall = ADD(Group A, Group B)
Expected: 150 points
```

### Ranking test matrix

  -----------------------------------------------------------------------
  Test ID                 Scenario                Expected result
  ----------------------- ----------------------- -----------------------
  M3-T01                  Aggregate three rounds  100
                          using ADD               

  M3-T02                  Aggregate using MAX     80

  M3-T03                  Aggregate using MIN     30

  M3-T04                  Calculate ordered       50
                          difference              

  M3-T05                  Select best result by   Correct round selected
                          points                  

  M3-T06                  Two rounds have equal   Correct time-based
                          points                  selection

  M3-T07                  Select best two of      180
                          three                   

  M3-T08                  Aggregate nested        150
                          expressions             

  M3-T09                  Apply two tie-breaking  Correct ordering
                          rules                   

  M3-T10                  All tie-breakers        Shared rank or
                          exhausted               configured fallback

  M3-T11                  Missing round result    Configured
                                                  missing-result policy
                                                  applied

  M3-T12                  Round result changes    Overall ranking
                                                  recalculated

  M3-T13                  Recalculate published   Historical snapshot
                          ranking                 remains unchanged

  M3-T14                  Two teams have          Correct shared ranking
                          identical results       behaviour

  M3-T15                  Build fixtures M3-F01   Configurations equal the
                          to M3-F06 in the        text-authored ones
                          visual builder          

  M3-T16                  Open an existing        Configuration
                          configuration in the    round-trips without
                          builder and save        changes

  M3-T17                  Create a circular       Error is shown and
                          aggregation reference   saving is blocked
                          in the builder          
  -----------------------------------------------------------------------

### Additional correctness requirements

-   Points and time have explicit units and types.
-   Time comparisons use consistent precision.
-   Difference operations have defined operand order.
-   Missing, incomplete, disqualified and zero-point results are
    distinguishable.
-   Rounding happens at explicitly defined calculation boundaries.
-   Circular calculation dependencies are prevented.

**Exit criteria:** Every mandatory fixture passes, including points/time
association tests. Calculation explanations are available for every
ranking result.

------------------------------------------------------------------------

## 6. M4 --- Tables and scheduling

**Priority:** P0\
**Objective:** Enable administrators to organize all games across
physical tables and time slots.

### Tasks and acceptance criteria

  -----------------------------------------------------------------------
  ID                      Feature                 Acceptance criteria
  ----------------------- ----------------------- -----------------------
  M4-01                   Table management        Admin can create, edit
                                                  and deactivate tables

  M4-02                   Table compatibility     Tables can be
                                                  restricted to
                                                  categories

  M4-03                   Time slot management    Admin can define
                                                  availability periods

  M4-04                   Break management        Breaks and unavailable
                                                  periods are respected

  M4-05                   Manual scheduling       Admin can assign games
                                                  manually

  M4-06                   Automatic scheduling    Scheduler generates
                                                  valid assignments

  M4-07                   Team conflict detection Teams cannot have
                                                  overlapping games

  M4-08                   Table conflict          Tables cannot host
                          detection               overlapping games

  M4-09                   Judge conflict          Judges cannot be
                          detection               assigned simultaneously

  M4-10                   Rest intervals          Minimum team rest time
                                                  is respected

  M4-11                   Schedule editing        Assignments can be
                                                  moved

  M4-12                   Locked assignments      Locked games remain
                                                  unchanged during
                                                  regeneration

  M4-13                   Schedule validation     Invalid configurations
                                                  produce actionable
                                                  errors

  M4-14                   Multi-day scheduling    Games can be
                                                  distributed across
                                                  multiple days and are
                                                  planned in the
                                                  multi-day schedule
                                                  planner (M4-14 detail
                                                  below)
  -----------------------------------------------------------------------

### Mandatory scheduling tests

  -----------------------------------------------------------------------
  Test ID                 Scenario                Expected result
  ----------------------- ----------------------- -----------------------
  M4-T01                  Assign one game to an   Assignment succeeds
                          available table         

  M4-T02                  Assign two simultaneous Second assignment
                          games to one table      rejected

  M4-T03                  Assign one team to      Conflict detected
                          simultaneous games      

  M4-T04                  Assign judge to         Conflict detected
                          overlapping games       

  M4-T05                  Schedule game during    Rejected
                          lunch break             

  M4-T06                  Schedule incompatible   Rejected
                          category on table       

  M4-T07                  Apply minimum rest      Constraint respected
                          interval                

  M4-T08                  Generate schedule with  Clear infeasibility
                          insufficient capacity   report

  M4-T09                  Regenerate schedule     Locked games remain
                          with locked games       unchanged

  M4-T10                  Schedule games across   All assignments retain
                          two days                correct dates

  M4-T11                  Move game to another    Conflicts re-evaluated
                          table                   

  M4-T12                  Two administrators edit Concurrent change
                          same schedule           detected
  -----------------------------------------------------------------------

### Scheduler fairness fixture

Input:

``` text
Teams: 12
Tables: 3
Rounds: 2
Games per team per round: 1
Duration per game: 15 minutes
Available time: 120 minutes
```

Expected:

-   24 total games.
-   8 slots of 15 minutes.
-   3 simultaneous games per slot.
-   Every team appears exactly twice.
-   No team is assigned simultaneously.
-   No table is double-booked.

The scheduler must produce a valid solution, but does not need to
produce one specific team ordering.

**Exit criteria:** All conflict tests pass and the scheduling engine
generates a complete valid schedule for the test fixture.

### M4-14 --- Multi-day schedule planner

**Status:** Implemented (P0–P3; see `docs/specifications/M4-tables-and-scheduling.md`)\
**Objective:** Give managers one overview of every competition day, in
which they can plan and rearrange the competition and everything around
it, and give staff, coaches and the public a read-only view of the same
schedule.

The planner shows **all competition days next to one another**. Each
day is a group of columns, **one column per category**, followed by the
event's **custom columns** (e.g. visitors, coaches); **rows are time of
day** on an axis shared by all days. It holds two kinds of blocks:

-   **Competition blocks** are the phases of a round:
    maintenance/practice, an optional robot check, and the scoring run.
    Each phase is its own block in the round's category column with its
    own day, start time and duration, so other blocks (e.g. lunch) can
    sit between them and they can be on different days. Only their order
    is checked. Rounds are never created or deleted in the planner.
-   **Custom blocks** are anything else (registration, opening ceremony,
    lunch, judges' briefing, award ceremony). They have a custom title,
    place, color and responsibility (free text), can cover one, several
    or all columns (categories and custom columns), and can be moved,
    resized and inserted freely.

Times are local times of day on a competition day, like
`competition_days.date`: no time zone conversion. Game order within a
scoring phase stays table + sequence (M4); the planner does not assign
times to individual games.

#### Data model (proposed)

  ------------------------------------------------------------------------------
  Collection / field              Purpose
  ------------------------------  ----------------------------------------------
  competition_days.starts_at,     Local time of day (HH:MM) bounding the
  competition_days.ends_at        planner's time axis for that day. Defaults
                                  08:00 and 18:00; ends_at is after starts_at.

  round_phases                    One phase of a round: round, phase
                                  (maintenance, check, scoring), day, starts_at
                                  (HH:MM), duration_minutes. A scoring record
                                  exists for every round, a maintenance record
                                  while testing_minutes > 0, a check record only
                                  if the round has a robot check. Empty day or
                                  starts_at means the phase is unplaced. At most
                                  one record per round and phase.

  rounds.testing_minutes,         Kept (M4) as the default durations of new
  rounds.scoring_minutes          phase records and mirrored from the placed
                                  phases, so existing consumers keep working.

  rounds.day                      Follows the day of the round's scoring phase,
                                  so judging (M5) and the public day logic (M6)
                                  keep working.

  schedule_blocks                 Custom blocks: event, day, starts_at,
                                  duration_minutes, title (required), place,
                                  color, responsibility (free text), categories
                                  and custom columns covered (both empty = all
                                  columns), public (bool).

  schedule_columns                Custom columns of an event next to the
                                  categories (e.g. visitors, coaches): name
                                  (unique per event), position, public (bool).
  ------------------------------------------------------------------------------

#### Requirements

  ------------------------------------------------------------------------------
  ID         Feature               Pri   Acceptance criteria
  ---------  --------------------  ----  ---------------------------------------
  M4-14-01   Day time window       P0    Each competition day has a start and
                                         end time; the planner's time axis
                                         covers exactly that window.

  M4-14-02   Independent phases    P0    Maintenance/practice, robot check and
                                         scoring of a round are separate blocks,
                                         each with its own day, start time and
                                         duration. Other blocks (e.g. lunch) can
                                         sit between them, and they can be on
                                         different days.

  M4-14-03   Custom blocks         P0    Managers can create blocks with title,
                                         day, start, duration, place, color,
                                         responsibility and the category columns
                                         it covers.

  M4-14-04   Block visibility      P1    Each custom block is internal (staff
                                         only) or public; competition blocks
                                         follow the event's publication state.

  M4-14-05   Planner grid          P0    All competition days are shown next to
                                         one another in date order. Each day is
                                         a group of columns, one per event
                                         category in category order; rows are
                                         time of day at 15-minute gridlines,
                                         covering the earliest start to the
                                         latest end of all day windows. Times
                                         outside a day's own window are shaded.

  M4-14-06   Competition blocks    P0    Every placed phase appears in its
                                         round's category column on its day,
                                         labelled with round name, phase and
                                         times. Phases of one round share a
                                         visual marker, and hovering or
                                         selecting one highlights its siblings.

  M4-14-07   Multi-column blocks   P0    A custom block covering all or several
                                         adjacent categories spans those
                                         columns; non-adjacent selections render
                                         one segment per column.

  M4-14-08   Overlap layout        P1    Overlapping blocks in one column are
                                         shown side by side; no block is hidden
                                         behind another.

  M4-14-09   Unplanned tray        P0    Rounds with unplaced phases are listed
                                         beside the grid, grouped by category,
                                         showing each unplaced phase; each can
                                         be dragged into its column.

  M4-14-10   Now indicator         P2    On the current day a line marks the
                                         current local time.

  M4-14-11   Move by drag          P0    Dragging a block changes its start
                                         time, snapping to 5 minutes, and moves
                                         only that block. Holding a modifier (or
                                         choosing 'move with later phases') also
                                         moves the round's later phases, keeping
                                         their gaps. Phases stay in their
                                         category column; custom blocks can
                                         change columns.

  M4-14-12   Resize by drag        P0    Dragging a block's lower edge changes
                                         only that block's duration; no other
                                         block moves. Minimums are enforced.

  M4-14-13   Robot check           P0    A robot check can be added to a round
                                         (default 10 minutes; it appears in the
                                         unplanned tray to be placed) or
                                         removed; removing it leaves the other
                                         phases where they are.

  M4-14-14   Move across days      P0    Any block can be dragged into the
                                         matching column of another day (or
                                         moved via the form); a round's phases
                                         may end up on different days. A round's
                                         games keep their tables and sequences.

  M4-14-15   Create in place       P0    Clicking or dragging over empty grid
                                         space opens a new custom block
                                         prefilled with that column, start and
                                         duration.

  M4-14-16   Deep links            P0    Every block has a stable URL that opens
                                         the planner scrolled to the block with
                                         its edit form; it survives reload and
                                         can be shared. Round links reach the
                                         round settings and back.

  M4-14-17   Accessible editing    P1    Every drag operation is also possible
                                         through form fields and the keyboard;
                                         dragging works with touch on tablets.

  M4-14-18   Delete, duplicate,    P1    Custom blocks can be deleted (with
             unplan                      confirmation) and duplicated to the
                                         same or another day. Rounds are never
                                         deleted from the planner; they can be
                                         unplanned.

  M4-14-19   Concurrent edits      P0    Every write carries the loaded version;
                                         a stale write returns 409, the planner
                                         reloads and says why. Other open
                                         planners update through the live
                                         revision.

  M4-14-20   Phase order           P0    A round whose phases are not in the
                                         order maintenance/practice, robot
                                         check, scoring, or that overlap one
                                         another, produces a phase_order issue.
                                         Gaps between phases are always allowed.

  M4-14-21   Category overlap      P0    Overlapping phases of different rounds
                                         of the same category produce a
                                         round_overlap issue on both blocks and
                                         in schedule validation.

  M4-14-22   Table overlap         P0    Overlapping scoring phases or robot
                                         checks of rounds whose games use the
                                         same table produce a table_overlap
                                         issue.

  M4-14-23   Judge overlap         P1    Overlapping scoring phases on different
                                         tables with the same fixed judge
                                         produce a judge_overlap issue.

  M4-14-24   Outside day window    P1    A block that extends beyond its day's
                                         window produces an outside_day issue;
                                         no block crosses midnight.

  M4-14-25   Free custom blocks    P0    Custom blocks never cause conflicts and
                                         may overlap anything.

  M4-14-26   Read-only schedule    P0    Event staff and coaches of published
                                         events see the same grid without
                                         editing controls; deep links open a
                                         read-only detail panel.

  M4-14-27   Public schedule       P1    Public pages show the same all-days
                                         grid with public blocks only, scrolled
                                         to the current day (M6-09 rule); TV
                                         mode shows the current day only.
                                         Extends M6-04 and M6-07.

  M4-14-28   Column filter         P1    Viewers can hide category columns and
                                         days; coaches start with their own
                                         teams' categories.

  M4-14-29   Live updates          P0    Planner changes increase the event's
                                         live revision; every open view reloads
                                         as in M6.

  M4-14-30   Times elsewhere       P1    The judge dashboard and coaches' My
                                         teams show round start times where set.

  M4-14-31   Print                 P2    A day prints legibly on one A4
                                         landscape page per day.

  M4-14-32   Undo                  P3    The last planner change can be undone.

  M4-14-33   Custom columns        P0    Managers can add, rename, reorder and
                                         delete custom columns (e.g. visitors,
                                         coaches) shown after the categories on
                                         every day; custom blocks can be placed
                                         in and dragged into them. Internal
                                         columns are staff only; a column with
                                         blocks cannot be deleted.
  ------------------------------------------------------------------------------

Minimum durations: 1 minute for every phase (a round without
maintenance has no maintenance block), custom blocks 5 minutes. Issues from
M4-14-20 to M4-14-24 are warnings shown on the blocks and returned by
schedule validation; they do not block saving, so managers can rearrange
through intermediate states.

#### Access

  Role                                    Planner
  --------------------------------------- ------------------------------
  Admin, event manager                    Edit
  Event staff (judges, head judges)       Read, internal blocks included
  Coach (published event)                 Read, public blocks only
  Public (published event)                Read, public blocks only

#### Tests

  ------------------------------------------------------------------------------
  Test ID      Scenario                        Expected result
  -----------  ------------------------------  ---------------------------------
  M4-14-T01    Place maintenance at 09:00 (30  Maintenance 09:00-09:30, scoring
               min) and scoring at 09:30 (60   09:30-10:30; no issue
               min)

  M4-14-T02    Drag that scoring block to      Scoring 10:00-11:00; maintenance
               10:00                           unchanged

  M4-14-T03    Extend the scoring block by 15  Scoring duration 75; nothing else
               min                             moves

  M4-14-T04    Extend the T01 maintenance      Maintenance 09:00-09:45; scoring
               block by 15 min                 unchanged; phase_order issue

  M4-14-T05    Resize scoring below 1 min or   Rejected; block keeps its
               a custom block below 5 min      previous size

  M4-14-T06    Create Lunch block covering     Spans all columns; title, place,
               all categories                  color and responsibility stored

  M4-14-T07    Move custom block to another    Categories, day and time stored
               column and day                  as dropped

  M4-14-T08    Move a round's scoring block    Scoring on day 2, maintenance on
               to the next day                 day 1, rounds.day is day 2, games
                                               unchanged

  M4-14-T09    Open a block deep link in a     Planner opens on that day with
               fresh session                   the block's form

  M4-14-T10    Open a deep link to a deleted   Not-found notice; planner still
               block                           opens

  M4-14-T11    Overlap two rounds of one       round_overlap issue on both
               category

  M4-14-T12    Overlap scoring phases sharing  table_overlap issue
               a table

  M4-14-T13    Extend a block past the day's   outside_day issue
               end

  M4-14-T14    Shrink a day window below       Blocks kept and flagged
               existing blocks                 outside_day

  M4-14-T15    Two managers move the same      Second write gets 409; planner
               block                           reloads

  M4-14-T16    Overlap two custom blocks       Both visible side by side; no
                                               issue

  M4-14-T17    Unplan a round's scoring block  Scoring in the tray; other phases
                                               and games unchanged

  M4-14-T18    Coach or judge opens planner    No editing controls; direct API
                                               writes rejected

  M4-14-T19    Public schedule with an         Internal block absent from the
               internal block                  public payload

  M4-14-T20    Edit a block while a TV         Display shows the change after
               display is open                 the live revision

  M4-14-T21    Add a robot check to the T01    10 min check in the tray; other
               round                           phases unchanged

  M4-14-T22    Place the check at 12:30 after  All stored as placed; no issue
               a 11:30-12:30 lunch block and
               scoring at 12:45

  M4-14-T23    Remove the robot check          Check record gone; maintenance
                                               and scoring unchanged

  M4-14-T24    Open the planner for a three-   All three days shown side by side
               day event                       in date order

  M4-14-T25    Days with different windows     Shared axis 08:00-18:00; second
               (08:00-18:00, 09:00-15:00)      day shaded outside its window

  M4-14-T26    Place scoring before            phase_order issue on the round
               maintenance

  M4-14-T27    Drag maintenance 30 min later   All phases move 30 min; gaps
               with 'move with later phases'   unchanged

  M4-14-T28    Add a Visitors column and       Column after the categories;
               create a block in it            block stored with that column

  M4-14-T29    Delete a column that still has  Refused until the block is moved
               a block                         or deleted

  M4-14-T30    Coach opens a planner with an   Judges column and its blocks not
               internal Judges column          shown
  ------------------------------------------------------------------------------

#### Out of scope

-   Clock times for individual games inside a scoring phase.
-   Automatic placement of rounds in time by the schedule generator.
-   Calendar (iCal) export.

#### Decisions

The proposed answers to the review questions were adopted:

1.  **Category overlap** is a warning, not a rejection.
2.  **Event-wide blocks** (no category selected) span all columns.
3.  **Colors** come from a fixed palette that works in light and dark
    mode.
4.  **Devices:** editing on tablets and desktops; phones are read-only
    and the days scroll horizontally.
5.  **Split phases:** one block per phase; a split phase is a possible
    later extension.

**Exit criteria:** All P0 requirements and M4-14 tests pass; a manager
can plan a two-day event with three categories entirely in the planner,
and coaches and TV mode show the result.

------------------------------------------------------------------------

## 7. M5 --- Judge interface and scoring workflow

**Priority:** P0\
**Objective:** Deliver a functional interface for judges to conduct and
score games.

### Tasks and acceptance criteria

  -----------------------------------------------------------------------
  ID                      Feature                 Acceptance criteria
  ----------------------- ----------------------- -----------------------
  M5-01                   Judge dashboard         Displays assigned games

  M5-02                   Assignment filtering    Games can be filtered
                                                  by day and table

  M5-03                   Game identification     Correct team, round and
                                                  table are displayed

  M5-04                   Dynamic score sheet     UI is generated from
                                                  category configuration

  M5-05                   Score entry             Judges can enter all
                                                  supported criterion
                                                  types

  M5-06                   Live score calculation  Score updates
                                                  immediately

  M5-07                   Stopwatch               Start, pause and stop
                                                  are supported

  M5-08                   Manual time entry       Judges can correct
                                                  recorded times

  M5-09                   Autosave                Draft scores survive
                                                  page reload

  M5-10                   Submission              Scores can be submitted

  M5-11                   Validation              Authorized users can
                                                  approve or reject

  M5-12                   Score correction        Corrections require
                                                  authorization and
                                                  reason

  M5-13                   Audit history           All score changes are
                                                  traceable

  M5-14                   Offline support         Draft scores
                                                  synchronize when online

  M5-15                   Guided robot check      Rounds with a robot
                                                  check appear on the
                                                  judge dashboard; the
                                                  check steps through the
                                                  table's teams with
                                                  their documents
  -----------------------------------------------------------------------

### Mandatory workflow tests

  -----------------------------------------------------------------------
  Test ID                 Scenario                Expected result
  ----------------------- ----------------------- -----------------------
  M5-T01                  Judge logs in           Judge dashboard shown

  M5-T02                  Judge opens assigned    Correct game displayed
                          game                    

  M5-T03                  Judge opens unassigned  Access denied
                          game                    

  M5-T04                  Enter additive score    Correct live total

  M5-T05                  Change exclusive option Previous option
                                                  deselected

  M5-T06                  Start and stop          Correct duration
                          stopwatch               recorded

  M5-T07                  Reload page with        Draft restored
                          unsaved draft           

  M5-T08                  Submit valid score      Status changes to
                          sheet                   submitted

  M5-T09                  Submit incomplete       Submission rejected
                          required criteria       

  M5-T10                  Head judge approves     Status changes to
                          score                   finalized

  M5-T11                  Judge changes finalized Change denied
                          score                   

  M5-T12                  Authorized correction   Old and new values
                                                  recorded

  M5-T13                  Disconnect during       Draft remains available
                          scoring                 

  M5-T14                  Reconnect               Draft synchronizes

  M5-T15                  Round has a robot check Check block on the
                                                  dashboard; guided check
                                                  shows each team's
                                                  documents in order

  M5-T15                  Synchronize outdated    Finalized score is not
                          draft                   overwritten
  -----------------------------------------------------------------------

### Usability acceptance criteria

-   A judge can access an assigned game within two interactions after
    login.
-   Score changes require no page reload.
-   The current total is always visible.
-   Submission status is clearly displayed.
-   The interface is usable at a tablet viewport of 768 × 1024 pixels.
-   No critical scoring action depends on hover.

**Exit criteria:** A complete game can be scored, submitted, approved
and reflected in the ranking.

------------------------------------------------------------------------

## 8. M6 --- Live competition and public interface

**Priority:** P1\
**Objective:** Enable the platform to operate as the central information
source during an actual competition.

### Tasks and acceptance criteria

  -----------------------------------------------------------------------
  ID                      Feature                 Acceptance criteria
  ----------------------- ----------------------- -----------------------
  M6-01                   Live rankings           Rankings update after
                                                  finalized score changes

  M6-02                   Provisional rankings    Incomplete results can
                                                  be identified

  M6-03                   Public leaderboard      Published rankings are
                                                  publicly accessible

  M6-04                   Schedule display        Upcoming games and
                                                  tables are displayed

  M6-05                   TV mode                 Full-screen display is
                                                  supported

  M6-06                   Category filtering      Public can switch
                                                  categories

  M6-07                   Day filtering           Public can view
                                                  individual competition
                                                  days

  M6-08                   Competition progress    Completed and remaining
                                                  games are shown

  M6-09                   Multi-day continuation  Competition can resume
                                                  on another day

  M6-10                   Result publication      Admin controls when
                                                  official rankings are
                                                  published
  -----------------------------------------------------------------------

### Tests

  -----------------------------------------------------------------------
  Test ID                 Scenario                Expected result
  ----------------------- ----------------------- -----------------------
  M6-T01                  Finalize score          Ranking updates

  M6-T02                  Change authorized score Ranking recalculated

  M6-T03                  Publish results         Public can access them

  M6-T04                  Unpublished results     Hidden from public

  M6-T05                  Filter category         Only selected category
                                                  displayed

  M6-T06                  Switch competition day  Correct games displayed

  M6-T07                  Open TV mode            No administration
                                                  controls visible

  M6-T08                  Restart event after     All existing results
                          overnight break         preserved

  M6-T09                  Refresh public          Current published data
                          leaderboard             retained
  -----------------------------------------------------------------------

**Exit criteria:** Judges, administrators and public displays can
operate simultaneously without inconsistent result states.

------------------------------------------------------------------------

## 9. M7 --- Communication, security and production readiness

**Priority:** P1\
**Objective:** Make the application suitable for deployment at an actual
WRO event.

### Tasks and acceptance criteria

  -----------------------------------------------------------------------
  ID                      Feature                 Acceptance criteria
  ----------------------- ----------------------- -----------------------
  M7-01                   Email service           Transactional emails
                                                  can be sent

  M7-02                   Email templates         Templates can be
                                                  configured

  M7-03                   Registration            Registration events
                          notifications           trigger emails

  M7-04                   Schedule notifications  Schedule changes can
                                                  trigger notifications

  M7-05                   CSV export              Teams, games and
                                                  results export
                                                  correctly

  M7-06                   XLSX export             Structured spreadsheets
                                                  are generated

  M7-07                   PDF results             Printable ranking
                                                  reports are generated

  M7-08                   Audit log               Important
                                                  administrative actions
                                                  are recorded

  M7-09                   Backup                  Database backup can be
                                                  created

  M7-10                   Recovery                Backup can be restored

  M7-11                   Security testing        Permission boundaries
                                                  are verified

  M7-12                   Load testing            Target concurrent users
                                                  are supported

  M7-13                   Monitoring              Errors and backend
                                                  availability are
                                                  observable

  M7-14                   Deployment              Production deployment
                                                  is reproducible
  -----------------------------------------------------------------------

**Status notes:** M7-12 (load testing with k6) is **deferred**: it is
not part of the first production release and does not block the M7 exit
criteria until it is scheduled again. M7-13 is specified in
`docs/specifications/M7-monitoring.md`.

### Tests

  -----------------------------------------------------------------------
  Test ID                 Scenario                Expected result
  ----------------------- ----------------------- -----------------------
  M7-T01                  Submit registration     Confirmation email
                                                  delivered

  M7-T02                  Reset password          Reset email delivered

  M7-T03                  Change schedule         Affected participants
                                                  notified

  M7-T04                  Export ranking to CSV   Correct data and values

  M7-T05                  Export ranking to XLSX  Correct columns and
                                                  formatting

  M7-T06                  Generate PDF ranking    Correct category and
                                                  ranking

  M7-T07                  Create backup           Backup file is valid

  M7-T08                  Restore backup          Records and
                                                  relationships preserved

  M7-T09                  Unauthorized API        Access denied
                          request                 

  M7-T10                  Concurrent score        No lost or silently
                          submissions             overwritten updates

  M7-T11                  Simulate server restart Application recovers

  M7-T12                  Simulate email provider Failure recorded and
                          failure                 retry policy applied
  -----------------------------------------------------------------------

**Exit criteria:** Production deployment, backup restoration, security
and operational tests all pass. Load testing (M7-12) is deferred.

------------------------------------------------------------------------

## 10. M8 --- Prototype feedback (P1 user tests)

**Priority:** P1\
**Objective:** Act on the findings of the first user tests with the p1
prototype: simplify roles and onboarding, make event setup repeatable,
and give managers one direct board for table, team and judge assignment.

### Tracking

-   [x] **M8-A** Remove the coach role from the product (M8-01 to M8-04; M8-05 is P3, not
    scheduled)
-   [x] **M8-B** Judge onboarding by CSV invitation, with a development
    email outbox (M8-06 to M8-12)
-   [x] **M8-C** Admin "view as" role switch (M8-13 to M8-18)
-   [x] **M8-D** Event setup flow and event templates (M8-19 to M8-24)
-   [x] **M8-E** Kanban board for tables, teams and judges (M8-25 to
    M8-33)

### M8-A --- Removal of the coach role

**Status:** M8-01 to M8-04 implemented (see `docs/specifications/M1-teams.md`). Decisions: the
team keeps an optional **contact** (stored in `coach_name` / `coach_email`) that receives schedule
emails when set; registration-status emails are retired; teams are **Active** or **Withdrawn**;
public sign-up stays. Open question 1 is settled: former coach accounts are kept, but grant
nothing.

Teams are created only by CSV import (M1-12). Coaches no longer have
accounts. The `coach` role stays in the data model, dormant, so existing
records and migrations remain valid; it is removed from everything users
see. Pulling teams from an external registration system over an API is a
later extension (M8-05).

  ------------------------------------------------------------------------------
  ID         Feature               Pri   Acceptance criteria
  ---------  --------------------  ----  ---------------------------------------
  M8-01      No coach in the UI    P1    No page, menu, role picker, email
                                         template, translation string or help
                                         text mentions coaches. Admins cannot
                                         grant the coach role.

  M8-02      No self registration  P1    Team registration and submission pages
                                         (M1-10) and the approval queue (M1-11)
                                         are removed. Imported teams are active
                                         right away.

  M8-03      CSV is the team       P1    The team list leads with CSV import;
             source                      teams can still be edited and deleted
                                         one by one. Import reports invalid
                                         rows as in M1-T10.

  M8-04      Coach access paths    P1    Coach-only routes and views (My teams,
             retired                     coach schedule view, coach access to
                                         team documents) are removed. Rules that
                                         grant coach access are removed or
                                         disabled, and API tests confirm a
                                         leftover coach account sees nothing
                                         beyond public data.

  M8-05      Team API import       P3    Teams are pulled from an external
                                         source over an API, mapped to the CSV
                                         import's fields and validation. Not
                                         scheduled; the CSV import's field
                                         mapping is kept reusable for it.
  ------------------------------------------------------------------------------

**Affected earlier requirements:** M1-10, M1-11 and tests M1-T08,
M1-T09 and M1-T11 are retired. The coach parts of M1-13, M4-14-26,
M4-14-28, M4-14-30 and the M4-14 access table no longer apply; public
read access is unchanged.

### M8-B --- Judge invitations

**Status:** Implemented (see `docs/specifications/M8-invitations.md`). Event managers invite
judges and head judges from the event's Staff tab; admins also event managers. Links are valid
for 14 days and single-use.

  ------------------------------------------------------------------------------
  ID         Feature               Pri   Acceptance criteria
  ---------  --------------------  ----  ---------------------------------------
  M8-06      Judge CSV upload      P1    An event manager uploads a CSV with
                                         name and email (optional: role judge
                                         or head judge). A preview lists new,
                                         existing and invalid rows before
                                         anything is saved.

  M8-07      Account and role      P1    Confirming creates an account for each
                                         new email and grants the judge role for
                                         this event. Existing users only get the
                                         role; duplicate emails in the file are
                                         merged.

  M8-08      Invitation email      P1    Every new judge gets an invitation
                                         email with a single-use, expiring link
                                         to set a password. Existing users get a
                                         "you were added to event X" email.

  M8-09      Invitation status     P1    The judge list shows invited, accepted
                                         and expired; managers can resend an
                                         invitation or revoke it.

  M8-10      Accept invitation     P1    Opening the link, setting a password
                                         and logging in takes the judge
                                         straight to their dashboard; the email
                                         counts as verified (M1-02).

  M8-11      Mock email outbox     P1    In development and test, emails are
                                         not delivered but stored. An outbox
                                         page (admins only, absent in
                                         production builds) lists every sent
                                         email with recipient, subject, time
                                         and rendered body, and links in it
                                         work.

  M8-12      Outbox in tests       P2    E2E tests can read the outbox (API or
                                         fixture) to follow invitation and
                                         password reset links.
  ------------------------------------------------------------------------------

Production delivery uses the email service of M7-01; the outbox is a
transport that replaces it, selected by configuration.

### M8-C --- Admin "view as" role switch

**Status:** M8-13 to M8-18 implemented (see `docs/specifications/M8-view-as.md`). The switch
issues a real token for the admin's stand-in account (holding only the chosen role) or, for a
specific person, that person's account read-only; the hotkey is Alt+Shift+V and sessions last
4 hours.

  ------------------------------------------------------------------------------
  ID         Feature               Pri   Acceptance criteria
  ---------  --------------------  ----  ---------------------------------------
  M8-13      Role switch           P1    An admin can view the app as an event
                                         manager, head judge or judge of a
                                         chosen event, from a button in the
                                         header or a hotkey.

  M8-14      Effective permissions P1    While switched, the API applies the
                                         permissions of the chosen role, not the
                                         admin's: what is hidden in the UI is
                                         also denied by the API.

  M8-15      Visible state         P1    A persistent banner shows the active
                                         role and event with an exit button; the
                                         same hotkey returns to admin.

  M8-16      Optional persona      P2    The admin can view as a specific judge
                                         to see exactly that judge's
                                         assignments.

  M8-17      Audit                 P1    Starting and ending a switch, and every
                                         write made while switched, are recorded
                                         in the audit log (M7-08) under the
                                         admin's own account.

  M8-18      Admins only           P1    Only admins can switch; the switch
                                         cannot be used to gain rights the admin
                                         does not already have.
  ------------------------------------------------------------------------------

### M8-D --- Event setup flow and templates

**Status:** M8-19 to M8-24 implemented (see `docs/specifications/M8-event-setup.md`). Open
question 4 is settled: rulesets are copied into the template, not referenced by version.

  ------------------------------------------------------------------------------
  ID         Feature               Pri   Acceptance criteria
  ---------  --------------------  ----  ---------------------------------------
  M8-19      Setup user stories    P1    The admin and event manager stories for
                                         setting up a new event are written down
                                         (spec in docs/specifications), from
                                         creating the event to a published
                                         schedule, based on the user test notes.

  M8-20      Guided setup          P1    A new event opens a setup checklist
                                         (days, categories and rulesets, tables,
                                         rounds, teams, judges, schedule) that
                                         shows what is done and links to each
                                         step. Steps can be done in any order
                                         where the data allows it.

  M8-21      Save as template      P1    An event can be saved as a template:
                                         days pattern, categories with
                                         rulesets, rounds, tables, planner
                                         custom columns and blocks. Teams,
                                         judges, games and scores are never
                                         included.

  M8-22      Template file         P1    A template downloads as a versioned
                                         file (JSON) and can be uploaded again,
                                         on the same or another installation.
                                         Invalid or newer-version files are
                                         rejected with a clear reason.

  M8-23      New event from        P1    Creating an event from a template asks
             template                    for name and first day; all dates shift
                                         relative to it. The new event is
                                         independent of the template.

  M8-24      Template library      P2    Uploaded templates are kept in a list
                                         admins can rename and delete.
  ------------------------------------------------------------------------------

### M8-E --- Kanban board for tables, teams and judges

**Status:** M8-25 to M8-33 implemented (see `docs/specifications/M8-board.md`). Decisions: the
number of judge slots is set **per category** (default 2) and every judge of a table scores its
games; the board gives each table **one category** (others appear as unsorted); started games stay
locked in place.

The board becomes the master view for creating tables and assigning
teams and judges to them. It complements the multi-day planner (M4-14),
which stays responsible for time.

Layout:

-   **Columns** are tables, grouped by category. Each group starts with
    a category divider.
-   **Judge rows** come first: two rows by default, up to the number of
    judges configured per table.
-   **Team rows** follow, in table order 1 (sequence), each consecutive round rotates by one slot. -> The board adjusts all rounds of all categories at once by default; a toggle allows editing one round only.

  ------------------------------------------------------------------------------
  ID         Feature               Pri   Acceptance criteria
  ---------  --------------------  ----  ---------------------------------------
  M8-25      Board view            P1    The board shows all tables of an event
                                         as columns grouped by category, each
                                         with its judges and its teams in
                                         sequence order.

  M8-26      Create tables         P1    A column can be added at the end of any
                                         category group, renamed and
                                         deactivated from the board (M4-01).

  M8-27      Category dividers     P1    Dragging a category divider across
                                         tables moves those tables into the
                                         neighbouring category (M4-02). Moving a
                                         table that already has teams of the
                                         old category asks for confirmation.

  M8-28      Move teams            P1    Teams can be dragged between tables and
                                         reordered within one. Moving a team to
                                         a table of another category is not
                                         allowed.

  M8-29      Move judges           P1    Judges can be dragged from an
                                         unassigned tray onto a judge slot and
                                         between tables; a judge assigned to
                                         two tables at once produces a conflict
                                         warning (M4-09).

  M8-30      Unassigned trays      P1    Teams and judges without a table are
                                         listed beside the board, filterable by
                                         category.

  M8-31      Round scope           P1    The board edits the assignments of all rounds
                                         at once by default; a toggle allows
                                         editing one round only.

  M8-32      Concurrent edits      P1    Writes carry the loaded version as in
                                         M4-14-19; stale writes reload the
                                         board, and other open boards update
                                         live.

  M8-33      Accessible editing    P2    Every drag action is also possible by
                                         keyboard and menu; dragging works with
                                         touch on tablets.
  ------------------------------------------------------------------------------

### Tests

  ------------------------------------------------------------------------------
  Test ID    Scenario                         Expected result
  ---------  -------------------------------  ----------------------------------
  M8-T01     Search the UI and translations   No user-facing mention found
             for "coach"

  M8-T02     Leftover coach account calls     Only public data returned
             team and document APIs

  M8-T03     Import teams from CSV            Teams are active without approval

  M8-T04     Upload a judge CSV with one      Preview shows 1 new, 1 existing,
             new, one existing and one        1 invalid; confirm creates one
             invalid row                      account and two roles

  M8-T05     Follow the invitation link from  Password set; judge dashboard
             the outbox                       shown

  M8-T06     Open an expired or used          Rejected with a resend hint
             invitation link

  M8-T07     Open the outbox in a production  Route and API absent
             build

  M8-T08     Admin switches to judge with     Judge dashboard shown; banner
             the hotkey                       visible

  M8-T09     While switched to judge, call    Denied by the API
             an event manager API

  M8-T10     Write while switched             Audit entry under the admin with
                                              the effective role

  M8-T11     Non-admin tries to switch        Denied

  M8-T12     Save an event as template and    Template has no teams, judges,
             download it                      games or scores

  M8-T13     Create an event from the         Same categories, rulesets, rounds,
             uploaded template with a new     tables and blocks; dates shifted
             start date

  M8-T14     Upload a malformed or            Rejected with a reason
             newer-version template

  M8-T15     Drag a team to another table of  Assignment and sequence stored
             the same category

  M8-T16     Drag a team to a table of        Drop refused
             another category

  M8-T17     Drag a category divider over a   Table moves category after
             table with teams                 confirmation

  M8-T18     Assign one judge to two tables   Conflict warning shown
             in the same round

  M8-T19     Two managers move the same team  Second write gets 409; board
                                              reloads
  ------------------------------------------------------------------------------

### Open questions

1.  **Coach data:** Are existing coach accounts deleted, or kept dormant
    until the API import (M8-05) defines who owns teams?
2.  **Judges per table:** Is the maximum number of judge slots per table
    set per event or per category? *Settled: per category (M8-E).*
3.  **Board and rounds:** Do most events keep the same table
    assignment for every round, so the board should edit all rounds at
    once by default? *Settled: yes, with a one-slot rotation per round
    and a toggle for one round (M8-E).*
4.  **Templates:** Should rulesets in a template be referenced by
    version or copied, when the template is used on another
    installation? *Settled: copied (M8-D).*

**Exit criteria:** All P1 requirements and M8 tests pass. A tester can
set up an event from a template, import teams and invite judges by CSV,
assign everything on the board, and check each role's view through the
admin role switch, with no mention of coaches.

------------------------------------------------------------------------

## 11. M9 --- Competition feedback

**Priority:** P1\
**Objective:** Act on feedback from running competitions: let a head
judge grant a re-run after a catastrophic failure, verify the robot's
program before the run, put the setup steps in the order people do them,
and deliver email through providers that no longer accept passwords.

### Tracking

-   [x] **M9-A** Mulligan run granted by a head judge (M9-01 to M9-05)
-   [x] **M9-B** Program name recorded at the robot check and shown on
    the score sheet (M9-06 to M9-09)
-   [x] **M9-C** Table setup after teams and judges in the setup
    checklist (M9-10 to M9-11)
-   [x] **M9-D** SMTP with OAuth 2.0 instead of basic auth (M9-12 to
    M9-15)

### M9-A --- Mulligan run

**Status:** M9-01 to M9-05 implemented (see `docs/specifications/M5-judging.md#mulligan-m9-a`).

In case of a catastrophic failure (field fault, a hit by a person, a
power cut at the table), the team can ask the head judge for a re-run.
The head judge grants it with a reason; the run's result is discarded
and the table judge scores the re-run on the same game.

  ------------------------------------------------------------------------------
  ID         Feature               Pri   Acceptance criteria
  ---------  --------------------  ----  ---------------------------------------
  M9-01      Grant a mulligan      P1    A reviewer (head judge, event manager,
                                         admin) can grant a mulligan on a game
                                         that has a score sheet in any status. A
                                         reason is required. Table judges cannot
                                         grant one.

  M9-02      Result discarded      P1    Granting clears the sheet (values, time,
                                         points, outcome back to completed) and
                                         returns it to draft. If the game was
                                         finalized, its result is cleared and it
                                         stops counting in the ranking until the
                                         re-run is approved.

  M9-03      Audited               P1    The audit trail records `mulligan` with
                                         the actor, the reason and the discarded
                                         result; the score sheet history shows
                                         it. The sheet counts its mulligans.

  M9-04      Re-run at the table   P1    The score sheet shows that a re-run was
                                         granted, by whom and why. A device
                                         draft or stopwatch from the discarded
                                         run never overwrites the re-run.

  M9-05      Normal workflow       P1    The re-run is submitted, approved,
                                         returned and corrected like any run.
  ------------------------------------------------------------------------------

### M9-B --- Program verification at the robot check

**Status:** M9-06 to M9-09 implemented (see `docs/specifications/M5-judging.md`).

  ------------------------------------------------------------------------------
  ID         Feature               Pri   Acceptance criteria
  ---------  --------------------  ----  ---------------------------------------
  M9-06      Program name input    P1    During the guided robot check, the
                                         judge enters the name of the program
                                         the team plans to run, per team and
                                         round. It is saved on the team's game
                                         of that round at that table.

  M9-07      On the score sheet    P1    The score sheet shows the program name
                                         prominently at the top, above the
                                         stopwatch, so the judge verifies it
                                         before starting the run. Without a
                                         name, the sheet says none was recorded.

  M9-08      Who can set it        P1    Table judges and reviewers of the game
                                         can set and change the name until the
                                         sheet is submitted; later changes need
                                         a reviewer. Archived events are
                                         read-only.

  M9-09      Mulligan keeps it     P2    A mulligan keeps the recorded program
                                         name.
  ------------------------------------------------------------------------------

### M9-C --- Setup order

**Status:** M9-10 and M9-11 implemented (see `docs/specifications/M8-event-setup.md`). The tables
step now also needs the judges step.

  ------------------------------------------------------------------------------
  ID         Feature               Pri   Acceptance criteria
  ---------  --------------------  ----  ---------------------------------------
  M9-10      Tables after teams    P1    The setup checklist (M8-20) lists
             and judges                  tables after teams and judges: days,
                                         categories, rounds, teams, judges,
                                         tables, schedule, publish.

  M9-11      Judges on tables      P1    "Every active table has a judge" moves
                                         from the judges step to the tables
                                         step, which is where it is fixed (the
                                         board). The judges step is done once
                                         judges are invited.
  ------------------------------------------------------------------------------

### M9-D --- SMTP with OAuth 2.0

Microsoft 365 and Google Workspace are retiring password (basic)
authentication for SMTP. The mail service (M7-01) must be able to
authenticate with OAuth 2.0 instead.

**Status:** M9-12 to M9-15 implemented for Microsoft 365 (see
`docs/operations/deployment.md#email-with-oauth-microsoft-365`). Decision: PocketBase's SMTP client
only supports password authentication, so an OAuth relay sidecar (`apps/mail-relay`, compose
profile `mail-oauth`) delivers with XOAUTH2 and client credentials. Google Workspace is not
covered yet. Verified end to end against a real Microsoft 365 tenant (2026-11-13).

  ------------------------------------------------------------------------------
  ID         Feature               Pri   Acceptance criteria
  ---------  --------------------  ----  ---------------------------------------
  M9-12      OAuth configuration   P1    Environment variables select OAuth 2.0
                                         and give the token endpoint, client id,
                                         client secret and scope (or refresh
                                         token). Basic auth keeps working when
                                         they are not set.

  M9-13      Token handling        P1    Access tokens are fetched and renewed
                                         automatically before they expire;
                                         secrets never appear in logs or the
                                         UI.

  M9-14      Same delivery         P1    Account emails and the outbox (M7-02,
                                         retries) work unchanged with OAuth; a
                                         token error is recorded like a mail
                                         server error and retried.

  M9-15      Documentation         P1    The deployment guide explains the
                                         Microsoft 365 and Google setup.
  ------------------------------------------------------------------------------

### Tests

  ------------------------------------------------------------------------------
  Test ID    Scenario                         Expected result
  ---------  -------------------------------  ----------------------------------
  M9-T01     Head judge grants a mulligan     Sheet back to draft and empty;
             on a finalized game with a       game result cleared; audit entry
             reason                           with reason and old result

  M9-T02     Grant a mulligan without a       400 `reason: required`
             reason

  M9-T03     Table judge tries to grant a     403
             mulligan

  M9-T04     An outdated device draft syncs   Refused as stale; re-run sheet
             after the mulligan               kept

  M9-T05     Judge enters a program name at   Name shown above the stopwatch
             the robot check, then opens the  on the score sheet
             score sheet

  M9-T06     Judge changes the program name   409; a reviewer can change it
             after submitting

  M9-T07     Setup checklist order            Tables listed after teams and
                                              judges; table without a judge
                                              keeps the tables step open

  M9-T08     Send an email with OAuth         Token fetched once and reused;
             configured (mock provider)       message delivered

  M9-T09     Token endpoint fails             Outbox message stays pending
                                              with the error and is retried
  ------------------------------------------------------------------------------

**Exit criteria:** All P1 requirements and M9 tests pass.

------------------------------------------------------------------------

## 12. M10 --- Trial run feedback

**Priority:** P1\
**Objective:** Act on the feedback from the trial run: keep judges oriented
at their table, make the robot check and the parts check steps the head
judge can see and control, fix the planner and board interactions that got
in the way, add printouts for the venue, and let the mail relay authenticate
with a certificate instead of a client secret.

### Tracking

-   [x] **M10-A** Judge workflow at the table (M10-01 to M10-07)
-   [x] **M10-B** Robot check, parts check and round file (M10-08 to M10-17)
-   [x] **M10-C** Zero-point time and time precision (M10-18 to M10-20)
-   [x] **M10-D** Planner editing (M10-21 to M10-24)
-   [x] **M10-E** Board and drag and drop (M10-25 to M10-29)
-   [x] **M10-F** Setup, print center and live (M10-30 to M10-36)
-   [x] **M10-G** OAuth for the mail relay with a certificate credential
    (M10-37 to M10-40)

Suggested order: M10-E and M10-D first (fixes, no data model change), then
M10-C (M10-19 is needed by M10-03 and the printouts), M10-B (largest; new
collections and API gates), M10-A, M10-F and M10-G. Each epic gets a
specification in `docs/specifications` (new `M10-*.md` or a section in the
M4, M5 and M8 specifications it changes) before implementation.

### M10-A --- Judge workflow at the table

**Status:** M10-01 to M10-07 implemented (see `docs/specifications/M5-judging.md#judge-workflow-at-the-table-m10-a`
and `docs/test-plans/M10-judge-workflow.md`). Decisions: an absent team needs no sign-off (it
cannot sign), a disqualified one does; the confirmation time is the server time at submission;
a returned sheet clears the sign-off like a mulligan; refusals are off by default and templates
carry the setting; a step is a top-level criterion or group of the ruleset; admins can step in
at tables like head judges.

Judges lost track of where they were and what came next. The score sheet
also gains a one-criterion-per-screen view and a team sign-off.

  ------------------------------------------------------------------------------
  ID         Feature               Pri   Acceptance criteria
  ---------  --------------------  ----  ---------------------------------------
  M10-01     Assigned table shown  P1    The judge dashboard names the table
                                         (and its category) the judge is
                                         assigned to on the selected day. The
                                         robot check and the score sheet show
                                         the table in their header. A judge
                                         without a table sees that none is
                                         assigned.

  M10-02     Back to the           P1    After a table judge confirms a run's
             dashboard                   score, the app opens the judge
                                         dashboard with the next open item
                                         marked, however the sheet was opened.
                                         Reviewers return to the review queue as
                                         before.

  M10-03     Run time in the       P1    The score sheet header shows the
             header                      recorded run time next to the points,
                                         in the event's time precision (M10-19).
                                         It appears when the stopwatch stops or
                                         a time is entered, follows later edits,
                                         and stays visible while scrolling.

  M10-04     Full team name        P1    On the judge dashboard, the robot check
                                         and the score sheet the team name is
                                         never cut off: badges in the row shrink
                                         or wrap first, then the name wraps.
                                         Where one line is fixed, the name
                                         scrolls (marquee); with reduced motion
                                         it wraps instead.

  M10-05     Step-by-step sheet    P2    The score sheet has a second view that
                                         shows one criterion per full screen
                                         with next, back, swipe and a position
                                         indicator, ending in a summary before
                                         submit. Both views edit the same draft;
                                         the chosen view is remembered per
                                         device. Works by keyboard.

  M10-06     Team slide to         P1    Before submit, the sheet shows the
             confirm                     final verdict (points, time, outcome)
                                         and the team confirms it with a slide
                                         control; releasing early does not
                                         confirm. The time of confirmation is
                                         stored on the sheet. Submit needs it.
                                         If the event allows refusals (event
                                         setting, off by default), the judge can
                                         instead record that the team refused,
                                         with a reason; otherwise the API
                                         rejects a refusal. A mulligan clears
                                         both. A keyboard alternative exists.

  M10-07     Head judge at a       P1    A head judge has a judge view: a launch
             table                       screen lists the event's tables with
                                         category, judges and progress; choosing
                                         one opens the same dashboard the judges
                                         of that table see, with robot check and
                                         scoring. Sheets record the head judge
                                         as author. The board assignment (M8-29)
                                         is not changed and the table can be
                                         switched at any time.
  ------------------------------------------------------------------------------

### M10-B --- Robot check, parts check and round file

**Status:** M10-08 to M10-17 implemented (see `docs/specifications/M10-checks.md` and
`docs/test-plans/M10-checks.md`). Decisions: the mode is one round field (`off`, synchronous,
asynchronous) mirrored by the planner's check phase; switching between synchronous and
asynchronous is fixed after the first check, turning the check off stays possible for managers;
head judges choose the mode but cannot turn it off; a table can be marked ready with unchecked
teams after a confirmation (absent teams are never checked); in asynchronous mode an absent team
is recorded without a check; every release is audited, and a release can be withdrawn while no
sheet of the round exists; a reopened check makes its table not ready again; a parts check is
confirmed by the active tables serving a covered category and can be reopened; the first round of
a day is the category's lowest-positioned round on that day; head judges and managers see the
round file at any time, other users get 404; marking a table ready needs a connection, team checks
are queued offline. Live updates use the event's live revision (M6-01).

Today a finished robot check is only remembered on the judge's device
(M5-15), so the head judge cannot see progress and nothing can depend on it.
M10-B stores it and lets it gate the run.

  ------------------------------------------------------------------------------
  ID         Feature               Pri   Acceptance criteria
  ---------  --------------------  ----  ---------------------------------------
  M10-08     Robot check by        P1    New rounds have a robot check. An event
             default                     manager can turn it off per round.
                                         Existing rounds keep what they have.
                                         Event templates (M8-21) carry the
                                         setting and the mode.

  M10-09     Check mode per round  P1    A round with a robot check runs it in
                                         synchronous (default) or asynchronous
                                         mode, set by the event manager or head
                                         judge until the round's first check is
                                         recorded.

  M10-10     Checks stored         P1    Each checked team is stored on the
                                         server per round and table, with judge
                                         and time, and each table's completion.
                                         Another device shows the same state;
                                         offline entries sync like score drafts
                                         (M5). A check can be reopened until
                                         scoring of that team starts.

  M10-11     Synchronous mode      P1    Every table confirms its check as
                                         complete (ready for the run). The head
                                         judge then releases the round for
                                         scoring. Until the release, score
                                         sheets of that round cannot be started
                                         or submitted (API and UI). Releasing
                                         while a table is not ready needs a
                                         reason and is audited. Table judges
                                         cannot release.

  M10-12     Asynchronous mode     P1    A team's score sheet unlocks as soon as
                                         that team's check is confirmed, without
                                         a release. An unchecked team's sheet is
                                         blocked and links to the check.

  M10-13     Head judge progress   P1    The head judge sees, per round and
                                         table, teams checked of total, the
                                         ready state and the release state,
                                         updated live.

  M10-14     Round without check   P1    A round whose robot check is off shows
                                         no check on the judge timeline and its
                                         scoring is not gated.

  M10-15     Parts check block     P1    The planner offers a parts check block
                                         type. It is placed on a day for
                                         categories like any block and belongs
                                         to no round. Placing it after the day's
                                         first scoring phase gives a planner
                                         warning.

  M10-16     Parts check           P1    Each table's judge confirms the parts
             completion                  check for the table; the head judge
                                         sees the tables and marks the block
                                         completed. Completing with tables still
                                         open asks for confirmation and is
                                         audited. With the block's option
                                         "blocks the first round" on (default),
                                         robot check and scoring of that day's
                                         first round in the covered categories
                                         are refused until it is completed. Days
                                         without the block are not gated.

  M10-17     Randomization file    P1    A head judge uploads one image or PDF
                                         (up to 10 MB) to a round, and can
                                         replace or remove it. Judges of that
                                         round see it on the robot check and the
                                         score sheet only once the check is
                                         confirmed: after the release in
                                         synchronous mode, after their table's
                                         check is complete in asynchronous mode,
                                         at once if the round has no check.
                                         Before that the API does not return it.
                                         It is never public.
  ------------------------------------------------------------------------------

**Affected earlier requirements:** M5-15 (check state moves from the device
to the server) and M4-14 (the robot check phase exists by default; new block
type). M9-06 to M9-09 are unchanged.

### M10-C --- Zero-point time and time precision

**Status:** M10-18 to M10-20 implemented (see `docs/specifications/M10-times.md` and
`docs/test-plans/M10-times.md`). Decisions: the zero-point time is a ruleset property
(`zeroPointsTimeMs`); "on by default" means a category's first ruleset starts with 120 s, while
existing rulesets and new versions keep their behaviour (M2-14). The game carries the counted
time, the score sheet the measured one. Times are cut, not rounded; the ranking uses the coarser
of the ranking configuration's own resolution and the event's precision. Exports write seconds
as numbers with the event's decimals (95.3) rather than m:ss, so spreadsheets can compute with
them.

  ------------------------------------------------------------------------------
  ID         Feature               Pri   Acceptance criteria
  ---------  --------------------  ----  ---------------------------------------
  M10-18     Time for zero points  P1    A ruleset has the option "time for a
                                         run with zero points", on by default
                                         with 120 s; the value is editable. When
                                         on, a run that scores 0 points counts
                                         with that time. The sheet says so and
                                         keeps the measured time in its history.
                                         Results under earlier ruleset versions
                                         do not change (M2-14).

  M10-19     Time precision        P1    An event sets the decimals of run
                                         times: none (default), tenths,
                                         hundredths or thousandths. The score
                                         sheet, stopwatch, ranking, live and TV
                                         views, exports (M7-05 to M7-07) and
                                         printouts all show times in it.

  M10-20     Precision in ranking  P1    Times are cut (not rounded) to the
                                         event's precision before ranking, so
                                         times shown as equal rank as equal. The
                                         measured milliseconds stay stored;
                                         changing the precision recalculates
                                         live rankings and leaves published
                                         snapshots as they are.
  ------------------------------------------------------------------------------

### M10-D --- Planner editing

**Status:** M10-21 to M10-24 implemented (see
`docs/specifications/M4-tables-and-scheduling.md#interface` and
`docs/test-plans/M10-board-and-planner.md`). Decisions: a completed drag still opens the dialog
prefilled; "leaving its day" means starting before 00:00 or ending after 24:00 (items outside the
day's hours are only flagged); a block spanning into another column brings that column's items
from the block's own start on; a multi-item shift is saved with PocketBase's batch API (one
transaction).

  ------------------------------------------------------------------------------
  ID         Feature               Pri   Acceptance criteria
  ---------  --------------------  ----  ---------------------------------------
  M10-21     Day times in planner  P1    The start and end time of a competition
                                         day can be edited from its header in
                                         the planner. Items now outside the day
                                         are flagged as out-of-window issues,
                                         not moved. The write is versioned like
                                         other planner edits (M4-14-19).

  M10-22     Block over            P1    Dragging over empty planner space
             categories                  across several adjacent columns creates
                                         one custom block that covers all of
                                         them (categories and custom columns).

  M10-23     Dialog on double      P1    A single click on empty planner space
                                         does nothing. A double click opens the
                                         new block dialog for that day, column
                                         and time. A completed drag (M10-22)
                                         still opens it prefilled.

  M10-24     Fix: move later       P1    With "move later" on (or Shift held),
                                         moving an item shifts every placed
                                         phase and block that starts at or after
                                         it in the same column(s) by the same
                                         amount, keeping gaps. A shifted block
                                         that spans several columns also shifts
                                         the later items of those columns.
                                         Earlier items do not move. If any item
                                         would leave its day, nothing moves and
                                         the reason is shown. The whole shift is
                                         one write and one undo step.
  ------------------------------------------------------------------------------

**Affected earlier requirements:** M10-24 replaces the current "move later"
behaviour, which only moves the later phases of the same round.

### M10-E --- Board and drag and drop

**Status:** M10-25 to M10-29 implemented (see `docs/specifications/M8-board.md` and
`docs/test-plans/M10-board-and-planner.md`). Decisions: labels count through the whole event in
board order; the word "Table" is in the language of the manager who creates or relabels ("Tisch 1",
"Tavolo 1"); the board has no undo, so M10-28 guarantees one write (not an undo step). Cause of the
scroll jump: while a write ran, the board removed its edit controls, which narrowed each group.

  ------------------------------------------------------------------------------
  ID         Feature               Pri   Acceptance criteria
  ---------  --------------------  ----  ---------------------------------------
  M10-25     Table label scheme    P1    An event chooses how tables are
                                         labelled: "Table 1", "1", "Table A" or
                                         "A". New tables get the next label;
                                         letters continue with AA after Z.
                                         "Relabel all" renames every table in
                                         board order after confirmation. Tables
                                         can still be renamed by hand. Templates
                                         carry the scheme.

  M10-26     Fix: board scroll     P1    Assigning or moving a team or judge,
                                         and updates from other users, leave the
                                         board's scroll position where it was.

  M10-27     Wrapping categories   P1    Category groups wrap onto further rows
                                         when they do not fit the width; a group
                                         is only scrolled sideways when it is
                                         wider than the board by itself.
                                         Category dividers (M8-27) and keyboard
                                         editing (M8-33) keep working.

  M10-28     Multi-select teams    P1    In the not-yet-placed tray, a click
                                         selects a team, Shift+click a range and
                                         Ctrl/Cmd+click toggles one. Dragging a
                                         selected team places all selected teams
                                         from the drop position in tray order,
                                         as one write. If any
                                         does not belong to the table's
                                         category, nothing is placed. Escape
                                         clears the selection; the menu action
                                         (M8-33) works on the selection.

  M10-29     Fix: text selection   P1    After any drag and drop in the app
                                         (board, planner, dividers, lists),
                                         dropped or cancelled, no text is left
                                         selected. Text in inputs stays
                                         selectable.
  ------------------------------------------------------------------------------

### M10-F --- Setup, print center and live

**Status:** M10-30 to M10-36 implemented (see `docs/specifications/M10-setup-print-live.md` and
`docs/test-plans/M10-setup-print-live.md`). Decisions: games have
no time of their own, so the workplace sheet shows the start of the round's scoring run; a team
matches a day filter by the scoring day of its rounds; records can be left out of a printout
individually; the print layout is A4 without page margins only while the print center is open;
"public" for the QR code means published or archived; the QR code links to the live page's
rankings tab and is hidden on the TV view with `qr=0`; progress segments are ordered by day and
round.

  ------------------------------------------------------------------------------
  ID         Feature               Pri   Acceptance criteria
  ---------  --------------------  ----  ---------------------------------------
  M10-30     Publish in checklist  P1    The publish row at the bottom of the
                                         setup checklist (M8-20) has its own
                                         publish button, with the same state and
                                         rules as the one in the header.

  M10-31     Print center          P1    An event has a print center for event
                                         managers, head judges and admins: it
                                         lists the printouts below, filters by
                                         category and day, previews, and prints
                                         or saves as PDF from the browser, like
                                         the reports of M7-07. Every printout is
                                         one A4 page per record (team, table);
                                         printing a selection gives one page
                                         each.

  M10-32     Robot parking label   P1    One A4 page per team for its robot
                                         parking spot: team name, category and
                                         organization, readable from 2 m.

  M10-33     Workplace sheet       P1    One A4 page per team for its workplace:
                                         team name, category, the team's
                                         schedule (every phase and game with
                                         day, time and table), its game table
                                         and the names of that table's judges.

  M10-34     Table assignment      P1    One A4 page per table for a chosen
                                         round, in three variants: teams only,
                                         judges only, or both. Teams are in
                                         playing order.

  M10-35     QR code to ranking    P2    The live event page (staff) and the TV
                                         view show a QR code of the event's
                                         public live ranking address; the print
                                         center offers it as a poster. It can be
                                         hidden on the TV view. It is generated
                                         in the browser and only shown while the
                                         event is public.

  M10-36     Progress per round    P1    The day's progress bar is divided into
                                         one segment per round, as wide as its
                                         share of the day's games and filled by
                                         its own finished games. Each segment is
                                         named with its counts, also for screen
                                         readers.
  ------------------------------------------------------------------------------

### M10-G --- OAuth with a certificate credential

**Status:** M10-37 to M10-40 implemented (see
`docs/operations/deployment.md#certificate-instead-of-a-client-secret`; tests in
`apps/mail-relay/tests/relay.test.ts`). Decisions: the assertion is signed with PS256 and names
the certificate by `x5t#S256`, the form Microsoft Entra ID recommends; only RSA keys are accepted
(Entra ID certificate credentials are RSA); an encrypted key needs
`SMTP_OAUTH_PRIVATE_KEY_PASSPHRASE`; the files are mounted read-only into the relay container
(`SMTP_OAUTH_CERTIFICATE_DIR`, default `./mail-relay-certificate`). The expiry warning is logged at
every start of the relay.

The mail relay (M9-D) authenticates to the token endpoint with a client
secret. Secrets expire and some tenants' policies forbid them; Microsoft
Entra ID accepts a certificate credential instead, where the relay proves
its identity with an assertion signed by the certificate's private key. The
rest of the OAuth flow stays as it is.

  ------------------------------------------------------------------------------
  ID         Feature               Pri   Acceptance criteria
  ---------  --------------------  ----  ---------------------------------------
  M10-37     Certificate           P1    Environment variables give an X.509
             credential                  certificate and its private key (PEM
                                         files) in place of the client secret.
                                         The relay then requests tokens with a
                                         signed client assertion (JWT per RFC
                                         7523, signed with the key, carrying the
                                         certificate's SHA-256 thumbprint)
                                         instead of client_secret. Setting both
                                         a secret and a certificate is a
                                         configuration error.

  M10-38     Assertion handling    P1    Each token request uses a new assertion
                                         (unique id, lifetime of at most 10
                                         minutes, audience the token endpoint).
                                         Tokens are cached and renewed as in
                                         M9-13; delivery with XOAUTH2 is
                                         unchanged.

  M10-39     Certificate checks    P1    A missing or unreadable file, a key
                                         that does not match the certificate, or
                                         an expired certificate stops the relay
                                         at start with a message that names the
                                         setting. A certificate expiring within
                                         30 days is logged as a warning. The key
                                         and assertions never appear in logs.

  M10-40     Same delivery         P1    Outbox, retries and error recording
                                         (M7-02, M9-14) work unchanged; a token
                                         endpoint that rejects the assertion is
                                         recorded like a mail server error and
                                         retried. Secret mode (M9-D) and basic
                                         auth keep working. The deployment guide
                                         explains creating the certificate and
                                         adding it to the Microsoft Entra app
                                         registration.
  ------------------------------------------------------------------------------

### Tests

API rules and gates are tested in `apps/backend/tests/m10-*.test.ts`,
calculations and components in unit tests next to the code (ranking and
scoring engines, planner `lib`, judging, board), the relay in `apps/mail-
relay`, and the flows marked by a UI scenario in `e2e`. Schema changes come
with migration tests.

  ------------------------------------------------------------------------------
  Test ID    Covers     Scenario                     Expected result
  ---------  ---------  ---------------------------  ---------------------------
  M10-T01    M10-01     Judge of table 3 opens the   Table 3 and its category
                        dashboard, the robot check   shown on all three
                        and a score sheet

  M10-T02    M10-02     Judge confirms a score on a  Judge dashboard shown; next
                        sheet opened by direct link  open item marked

  M10-T03    M10-03     Stop the stopwatch at 95.37  Header shows 1:35.3 beside
                        s with precision tenths,     the points and follows the
                        then edit the time           edit

  M10-T04    M10-04     60-character team name at    Whole name readable, no
                        360 px width on dashboard,   ellipsis; no animation with
                        check and sheet              reduced motion

  M10-T05    M10-05     Enter values in the step     Same values in both; one
                        view, switch to the list     draft; view remembered
                        view, reload

  M10-T06    M10-05     Step through to the last     Summary shown; normal
                        criterion and submit         submit flow

  M10-T07    M10-06     Submit without team          Button disabled; API 400
                        confirmation or refusal      `team_confirmation:
                                                     required`

  M10-T08    M10-06     Release the slider halfway,  Not confirmed; confirmed
                        slide to the end, then       with the time stored;
                        grant a mulligan             cleared by the mulligan

  M10-T09    M10-06     Refusals off: record a       400 `refusal: not_allowed`;
                        refusal. Refusals on:        400 `reason: required`;
                        record one without, then     then submit allowed
                        with a reason

  M10-T10    M10-07     Head judge picks a table on  Sheet saved with the head
                        the launch screen and        judge as author; board
                        scores a game                unchanged

  M10-T11    M10-07     Head judge of another        403
                        event, or a judge, requests
                        the table list

  M10-T12    M10-08,    Create a round; run the      New round: check on,
             M10-09     migration on rounds with     synchronous; old rounds
                        and without a check          unchanged

  M10-T13    M10-10     Check two teams on one       Both shown as checked with
                        device, open the check on    judge and time
                        another

  M10-T14    M10-11     Synchronous round: start a   409 `round: not_released`;
                        score sheet before the       sheet locked in the UI
                        release

  M10-T15    M10-11     All tables ready; head       Sheets unlock on every
                        judge releases the round     table without reload

  M10-T16    M10-11     Release while one table is   Refused; then released with
                        not ready, without and with  an audit entry
                        a reason

  M10-T17    M10-11     Table judge calls the        403
                        release

  M10-T18    M10-12     Asynchronous round: open     Blocked with a link to the
                        the sheet of an unchecked    check; then unlocked
                        team, then confirm its
                        check

  M10-T19    M10-13     Head judge watches a round   Counts and ready states
                        while two tables check       update live
                        teams

  M10-T20    M10-14     Turn the robot check off     No check on the judge
                        for a round                  timeline; scoring open

  M10-T21    M10-15     Place a parts check block    Block stored without a
                        after the first scoring      round; planner warning
                        phase

  M10-T22    M10-16     Parts check open: start      409 `parts_check: open` for
                        robot check and scoring of   covered categories only
                        the day's first round

  M10-T23    M10-16     All tables confirm; head     First round unlocks;
                        judge completes the block    completion audited

  M10-T24    M10-16     Head judge completes with    Confirmation names the
                        one table open; a day        table, then audited; day
                        without the block            not gated

  M10-T25    M10-17     Judge requests the round     Not returned before; shown
                        file before and after the    on check and sheet after
                        check is confirmed (both
                        modes)

  M10-T26    M10-17     Upload a 12 MB file or a     Rejected with a reason;
                        .zip; table judge uploads;   403; not found
                        anonymous request

  M10-T27    M10-18     Run with 0 points and 43 s   Counts with 120 s; 43 s
                        measured, option on          kept in the history

  M10-T28    M10-18     Same run with the option     Measured time counts
                        off; a run with 5 points

  M10-T29    M10-18     Finalized result under an    Unchanged
                        earlier ruleset version

  M10-T30    M10-19     95 379 ms at each precision  1:35, 1:35.3, 1:35.37 and
                        on sheet, ranking, live,     1:35.379 everywhere;
                        TV, export and print         exports 95 to 95.379 s

  M10-T31    M10-20     Equal points, 95 100 ms and  Tied on time (next key
                        95 900 ms, precision none,   decides); then ranked apart
                        then tenths

  M10-T32    M10-20     Change the precision after   Live ranking recalculated;
                        results exist                snapshots unchanged

  M10-T33    M10-21     Move a day's start later     Saved, item flagged out of
                        than its first item; stale   window; 409 and reload
                        write

  M10-T34    M10-22     Drag over empty space        One block covering the
                        across three category        three categories
                        columns

  M10-T35    M10-23     Single click, then double    Nothing; dialog with that
                        click on empty planner       day, column and time
                        space

  M10-T36    M10-24     Move later: move the second  Items 2 to 4 shift 15 min,
                        of four items in a column    gaps kept; item 1 stays
                        by 15 min

  M10-T37    M10-24     A later block spans columns  Later items of B shift too;
                        A and B                      earlier items of B stay

  M10-T38    M10-24     A shift would push the last  Nothing moves, reason
                        item past the day's end;     shown; undo restores all in
                        undo a valid shift           one step

  M10-T39    M10-25     Scheme "A": add three        A, B, C; Table 1 to 3 in
                        tables; relabel all as       board order; AA
                        "Table 1"; add a 27th
                        lettered table

  M10-T40    M10-26     Scroll the board to the      Scroll position unchanged
                        right, assign a team;        both times
                        another user moves a team

  M10-T41    M10-27     Three categories at 1024     Groups wrap, no page
                        px; drag a divider between   scroll; table changes
                        wrapped groups               category

  M10-T42    M10-28     Shift-select three teams     Three placed in tray order
                        and drop them on a table     with one write

  M10-T43    M10-28     Selection with a team of     Drop refused; nothing
                        another category dropped on  placed
                        a table

  M10-T44    M10-29     Drag and drop, and cancel a  Selection empty afterwards;
                        drag, on the board and the   input text still selectable
                        planner

  M10-T45    M10-30     Checklist incomplete, then   Button follows the header
                        complete; publish from the   button; event published
                        bottom button

  M10-T46    M10-31,    Print parking labels for     One A4 page per team of it
             M10-32     one category; a judge opens  with name and category;
                        the print center             denied

  M10-T47    M10-33     Workplace sheet of a team    All its phases and games
                        with games on two days       with time and table; judges
                                                     named

  M10-T48    M10-34     Table assignment of a round  One A4 page per table;
                        in the three variants        teams only, judges only,
                                                     both; playing order

  M10-T49    M10-35     Decode the QR code on the    Public live ranking
                        TV view; open the TV view    address; no code
                        of a non-public event

  M10-T50    M10-36     Day with rounds of 8 and 4   Two segments 2:1; first
                        games, 6 and 0 finished      filled to 75 %; counts in
                                                     text

  M10-T51    M10-37,    Send an email with a         Request has a
             M10-38     certificate configured       client_assertion verifiable
                        (mock token endpoint)        with the certificate, no
                                                     client_secret; token
                                                     reused; delivered

  M10-T52    M10-38     Two token requests after     Different assertion ids;
                        expiry                       lifetime at most 10 min

  M10-T53    M10-37,    Start with a missing key, a  Start fails naming the
             M10-39     mismatched key, an expired   setting; key not in logs
                        certificate, and both
                        secret and certificate set

  M10-T54    M10-40     Token endpoint rejects the   Message pending with the
                        assertion; rerun M9-T08 and  error and retried; both
                        M9-T09                       pass
  ------------------------------------------------------------------------------

### Open questions

Open items have a working assumption, already written into the criteria
above; work proceeds on it unless decided otherwise.

1.  **Certificate (M10-G):** Is the certificate a TLS client certificate for
    a provider SMTP relay, or a credential that replaces the client secret
    in the OAuth token request? *Settled: it replaces the client secret
    (M10-37).*
2.  **Scored time (M10-03):** Is it the run's recorded time or the time of
    day the run was scored? *Settled: the recorded run time.*
3.  **Default check mode (M10-09):** Synchronous or asynchronous? *Settled:
    synchronous.*
4.  **Round file release (M10-17):** In synchronous mode, is the file shown
    at the head judge's release or as soon as a table's own check is
    complete? *Settled: at the release.*
5.  **Team refusal (M10-06):** May a judge submit when the team refuses to
    confirm? *Settled: only if the event allows refusals (event setting),
    with a reason.*
6.  **New block dialog (M10-23):** Does a completed drag still open the
    dialog (assumed), or should it create the block at once?
7.  **Table labels (M10-25):** Do labels count through the whole event
    (assumed) or restart per category?
8.  **Time precision (M10-20):** Are times cut (assumed, as the stopwatch
    shows them) or rounded?
9.  **Zero-point time (M10-18):** Is 120 s a fixed default (assumed) or
    should it follow the ruleset's maximum run time?
10. **Printouts (M10-32 to M10-34):** One A4 page per team or table, or
    several labels per page? *Settled: one A4 page per record (M10-31).*

**Exit criteria:** All P1 requirements and M10 tests pass. In a rehearsal, a
head judge completes the parts check, releases a synchronous round after the
robot check, steps in at a table, and a team signs its score sheet; the
manager prints the venue sheets and no planner or board interaction from the
trial run feedback reproduces.

------------------------------------------------------------------------

## 13. M11 --- Event setup flow

**Priority:** P1\
**Objective:** Close the gap between the logical setup of an event (the
setup checklist of M8-20) and the screens an admin uses to do it. Today
rounds are a page and a tab away, behind a category's Ranking button,
rulesets behind its Rules button, and several checklist links land a page or a tab
short of the work. The Categories tab becomes a grid of categories by
rounds, so the per-category setup is visible and editable in one place; the
checklist stays a list and its links go straight to the work and back.

### Tracking

-   [ ] **M11-A** Categories grid and setup flow alignment (M11-01 to M11-14)
-   [ ] **M11-B** Event workspace navigation (M11-15 to M11-21)

The user flow analysis behind this epic (logical steps against UI paths,
with five gaps and six friction points) and the implementation plan are in
`docs/specifications/M11-setup-flow.md`. The navigation review behind M11-B
(seven findings, N1 to N7) is in `docs/specifications/M11-event-navigation.md`.

### M11-A --- Categories grid and setup flow alignment

Each requirement answers one finding of the flow analysis: gaps G1 to G5,
friction points F1 to F6 (see the specification).

  ------------------------------------------------------------------------------
  ID         Feature               Pri   Acceptance criteria
  ---------  --------------------  ----  ---------------------------------------
  M11-01     Categories by rounds  P1    The Categories tab shows the event's
                                         categories as a grid: one row per
                                         category, one column per round position
                                         (1st, 2nd, 3rd round …, as many as the
                                         category with the most rounds). A cell
                                         shows the round's key and name, its
                                         game, its competition day and start,
                                         and its robot check mode; a category
                                         with fewer rounds leaves the rest of
                                         its row empty. Each row keeps what the
                                         list row has today: code, name, team
                                         size, age, maximum teams and its
                                         actions (Ranking, Rules, Edit, Save as
                                         template, Delete). The category column
                                         stays in view while the grid scrolls
                                         sideways.

  M11-02     Rounds in the grid    P1    For event managers, each row ends in an
                                         Add round cell, and choosing a round
                                         cell opens that round's form (the
                                         fields of the Rounds tab, M3-01) in a
                                         dialog on the Categories tab; it saves,
                                         deletes and cancels like the Rounds
                                         tab, with the same rules. The grid
                                         shows the change at once. The Rounds
                                         tab of the category page stays and
                                         edits the same rounds.

  M11-03     Ruleset state in row  P1    Each row shows whether every game of
                                         the category has a published ruleset. A
                                         round whose game has no published
                                         ruleset is marked in its cell, and the
                                         row's Rules action is highlighted with
                                         the reason ("No published ruleset" or
                                         "Draft only"). A category just created
                                         shows this at once.

  M11-04     Grid by keyboard      P1    The grid is an ARIA grid: one tab stop,
                                         arrow keys move between cells, Enter
                                         opens a round or adds one; each cell's
                                         name reads category, round position and
                                         round ("RM-J, round 2, R2 Final,
                                         Saturday 10:00"). Below 768 px each
                                         category is a card with its rounds as a
                                         list and its actions below. Everyone
                                         who can see the Categories tab sees the
                                         grid; only event managers and admins
                                         can change rounds.

  M11-05     Start time on round   P2    The round form (grid and Rounds tab)
                                         has an optional start time next to its
                                         day; saving it places the round's
                                         scoring phase in the planner at that
                                         time, so a round can be timed without
                                         opening the planner. A time outside the
                                         day or a stale planner version is
                                         reported like a planner move, and the
                                         round stays open for editing.

  M11-06     Checklist lands on    P1    The setup checklist (M8-20) stays a
             work                        list. Its Categories and rulesets and
                                         its Rounds steps open the Categories
                                         tab, where both are now visible
                                         (M11-01, M11-03). The Schedule step
                                         shows placed games and timed rounds
                                         separately, each with its own link: the
                                         Assignments tab for placing, the
                                         planner for timing.

  M11-07     Honest needs          P1    The Rounds step needs Competition days
                                         and Categories and rulesets, matching
                                         the fields of the round form. When the
                                         event has no day, the round form says
                                         so and links to the Overview tab.

  M11-08     Way back              P1    The ruleset page, the category page
                                         (ranking, rounds) and the planner show
                                         a Back button to the page they were
                                         opened from (`from`, as M10-02);
                                         without one, Back from a category's
                                         pages goes to the event's Categories
                                         tab, not the Overview.

  M11-09     Tables without        P1    When active tables have no judge, the
             judges                      Tables step names them ("Table 2, Table
                                         3 have no judge"), so an event made
                                         from a template shows which copied
                                         tables still need judges.

  M11-10     Always a draft        P1    Creating an event always makes a draft:
                                         the event dialog has no Status field
                                         and the API rejects another status on
                                         create (superusers excepted). Publish,
                                         Archive and Restore in the header are
                                         the only status changes.

  M11-11     First day at create   P1    The empty-event dialog asks for an
                                         optional first day (date, start and
                                         end, prefilled 08:00 to 18:00). With a
                                         date, the event is created with that
                                         day; an invalid day creates neither.
                                         The Days step is then done.

  M11-12     One create dialog     P2    "New event" opens one dialog with a
                                         choice: empty, or from a template
                                         (admins only; others see only empty).
                                         The template library's New event opens
                                         the same dialog with that template
                                         chosen. The separate "From template"
                                         button goes.

  M11-13     Publish confirm       P1    Publishing an event whose setup is not
                                         complete, from the header or the
                                         checklist, first shows an in-page
                                         confirmation listing the open steps;
                                         the manager can publish anyway or go to
                                         the setup. A complete setup publishes
                                         without a question. Steps stay unlocked
                                         (M8-20).

  M11-14     One name per place    P1    The Assignments tab's URL value becomes
                                         `assignments`; `?tab=schedule` and
                                         `/events/{id}/board` keep working. The
                                         setup step "Tables" is titled "Tables
                                         and judges". Tabs follow the setup
                                         order: Overview, Setup, Categories,
                                         Teams, Staff, Assignments, Public
                                         results, Messages, Activity. All four
                                         languages are updated.
  ------------------------------------------------------------------------------


### M11-B --- Event workspace navigation

Each requirement answers one finding of the navigation review: N1 to N7
(see `docs/specifications/M11-event-navigation.md`).

  ------------------------------------------------------------------------------
  ID         Feature               Pri   Acceptance criteria
  ---------  --------------------  ----  ---------------------------------------
  M11-15     One event frame       P1    The event page, the planner, the print
                                         center and a category's ranking and
                                         rules pages show the same event header
                                         and event navigation. Off the event
                                         page, the event name links to it.

  M11-16     Actions in the        P1    The event header holds actions only:
             header                      Publish (drafts), Edit, and a More menu
                                         with Save as template and Archive or
                                         Restore. Below 640 px Edit and More are
                                         icons; the header does not wrap.

  M11-17     Places in the         P1    The event navigation holds places only,
             navigation                  as links with `aria-current`, in four
                                         groups: Overview, Setup · Categories,
                                         Teams, Staff · Assignments, Planner,
                                         Print · Public results, Messages,
                                         Activity. Visibility per role is
                                         unchanged. Review scores and Live
                                         results end the row, marked as leaving
                                         the event.

  M11-18     Section toolbars      P2    The planner's live indicator, Print and
                                         New block sit in its toolbar; the print
                                         center has no back link of its own.
                                         Replaces the planner's Back of M11-08.

  M11-19     Events stays current  P1    The main navigation marks Events on
                                         every page of the event frame and on
                                         team pages.

  M11-20     Admin menu            P1    The admin pages are one Admin menu in
                                         the main navigation, current on any
                                         admin page.

  M11-21     Drafts open on Setup  P2    An event manager opening a draft
                                         without `?tab=` lands on Setup; all
                                         other cases land on Overview. An
                                         explicit `?tab=` wins.
  ------------------------------------------------------------------------------

### Tests

API changes are tested in `apps/backend/tests/m11-*.test.ts`, the grid and
dialogs in unit tests next to the code, and the first-event flow end to end
in `e2e` (empty event and from a template).

  ------------------------------------------------------------------------------
  Test ID    Covers     Scenario                     Expected result
  ---------  ---------  ---------------------------  ---------------------------
  M11-T01    M11-01     RME with 3 rounds, RMJ with  Three rows, three round
                        2, RMS with none             columns; RMJ's third and
                                                     RMS's cells empty; actions
                                                     in each row

  M11-T02    M11-02     Manager adds a round to RMS  Each change shows in the
                        from the grid, edits RMJ     grid and on the Rounds tab
                        round 2, deletes it

  M11-T03    M11-02,    Coach and judge open the     Grid shown read-only; no
             M11-04     Categories tab               Add round, no round form

  M11-T04    M11-03     Category with a draft only;  Rules highlighted with
                        a new category               "Draft only" / "No
                                                     published ruleset"; its
                                                     rounds marked

  M11-T05    M11-04     Keyboard only: reach RMJ     Round form opens; the
                        round 2 and press Enter      cell's name reads category,
                                                     position, round, day and
                                                     start

  M11-T06    M11-04     Categories tab at 375 px     One card per category,
                        width                        rounds listed, actions
                                                     below; no sideways page
                                                     scroll

  M11-T07    M11-05     Add a round on day 1         First: planner shows it at
                        starting 10:00; then 23:30   10:00, round timed; second:
                        on a day ending 18:00        error, round kept open

  M11-T08    M11-06     Open the Rounds and the      Categories tab; schedule
                        Categories and rulesets      shows placed done, timed 2
                        steps; Schedule with all     of 3, with board and
                        placed, one round untimed    planner links

  M11-T09    M11-07     Event without days opens     "Needs Competition days
                        the rounds step and the      first"; form explains and
                        round form                   links to Overview

  M11-T10    M11-08     Open Rules from the          Categories tab; Setup tab
                        Categories tab, press Back;
                        open the planner from the
                        checklist, press Back

  M11-T11    M11-09     Event from a template, no    Tables step names the
                        judges yet                   copied tables without a
                                                     judge

  M11-T12    M11-10     POST an event with status    400; the dialog has no
                        published as an admin        status field and creates a
                                                     draft

  M11-T13    M11-11     Create an empty event with   One day, Days step done;
                        a first day; with a day      error and no event
                        ending before it starts

  M11-T14    M11-12     Admin and event manager      Admin can choose a
                        open New event               template; manager sees only
                                                     empty

  M11-T15    M11-13     Publish with an incomplete   First asks, listing open
                        setup, then with a complete  steps; second publishes at
                        one                          once

  M11-T16    M11-14     Open an old `?tab=schedule`  Assignments tab shown; URL
                        link and                     uses `assignments`; tabs in
                        `/events/{id}/board`         setup order
  M11-T17    M11-15,    Manager opens the planner,   Same header and navigation
             M11-16,    the print center and a       on each, current item
             M11-17     category's ranking page      marked; header has no links
                                                     but the event name
  M11-T18    M11-18     Planner opened from the      Planner current in the
                        checklist; then Setup        navigation; Setup opens the
                                                     checklist in one click
  M11-T19    M11-19     Open the planner             Events marked in the main
                                                     navigation
  M11-T20    M11-20     Admin and coach sign in      Admin sees one Admin menu
                                                     with all admin pages; coach
                                                     sees none
  M11-T21    M11-21     Manager, judge open a        Manager on Setup, judge on
                        draft; manager a published   Overview; published on
                        event                        Overview
  ------------------------------------------------------------------------------

### Open questions

Open items have a working assumption, already written into the criteria
above; work proceeds on it unless decided otherwise.

1.  **Columns (M11-01):** Rounds line up by position (assumed), or by round
    key, so that R2 of every category shares a column even when one category
    skips a key?
2.  **Category library (M11-01):** The grid is on the event's Categories tab
    only (assumed); the category library at /admin/categories stays a list.
3.  **Row details (M11-01):** Team size, age and maximum teams stay in the
    row header (assumed), or move into the Edit dialog to keep rows short?
4.  **Back to draft (M11-10):** Without a status field, a published event
    can no longer return to draft. Is that wanted (assumed), or does the
    header need an Unpublish button?

**Exit criteria:** All P1 requirements and M11 tests pass. In a user test,
an admin who has not seen the app before sets up an event from empty to
published following the setup checklist, adds and times every category's
rounds on the Categories tab without opening a category page, never lands on
a page without the work a link promised, and gets back with one click from
every page a link opened; the same admin sets up a second event from a
template.

------------------------------------------------------------------------
## 14. Cross-project quality requirements

These requirements apply to every milestone.

### Test coverage targets

Coverage is a supporting metric, not a substitute for meaningful test
cases.

  Area                                          Minimum target
  ------------------------- ----------------------------------
  Scoring engine                             95% line coverage
  Ranking engine                             95% line coverage
  Scheduling engine                          90% line coverage
  Backend services                           80% line coverage
  Frontend components                        70% line coverage
  Critical user workflows     100% of defined workflows tested

Critical calculations should also have branch coverage and
property-based tests.

### Required test layers

  Layer             Suggested tool                      Purpose
  ----------------- ----------------------------------- -------------------------------
  Unit              Vitest                              Pure business logic
  Integration       Vitest + PocketBase test instance   Database and API
  E2E               Playwright                          Complete user workflows
  API security      Automated API tests                 Permission enforcement
  Load              k6                                  Concurrent users and requests
  Static analysis   TypeScript / ESLint                 Code quality

### System invariants

The following properties must be continuously checked:

1.  A finalized score cannot change without an authorized correction.
2.  A game cannot have more than one active team assignment.
3.  A table cannot host overlapping games.
4.  A judge cannot have overlapping assignments.
5.  A ranking result must be reproducible from its source scores and
    ruleset.
6.  A selected points result retains its associated time.
7.  Changing a template does not mutate historical competition results.
8.  An unauthorized user cannot read or modify restricted competition
    data.

------------------------------------------------------------------------

## 15. Definition of Done

A task may only be marked complete when all applicable conditions are
satisfied.

-   [ ] Implementation merged into the main branch.
-   [ ] Acceptance criteria fulfilled.
-   [ ] Unit tests pass.
-   [ ] Integration tests pass where applicable.
-   [ ] E2E tests pass where applicable.
-   [ ] No unresolved critical or high-severity bugs.
-   [ ] Permissions verified.
-   [ ] Documentation updated.
-   [ ] Manual verification completed.
-   [ ] Test evidence linked to the task.

A task is not complete merely because its code has been merged. Its
acceptance tests must also pass.

------------------------------------------------------------------------

## 16. Project tracking model

Track progress at three levels:

-   **Milestone:** Overall delivery stage.
-   **Task:** Individual development unit.
-   **Acceptance criterion:** Independently verifiable requirement.

### Task statuses

  Status        Meaning
  ------------- -------------------------------
  Backlog       Not yet started
  Ready         Requirements clarified
  In progress   Currently being implemented
  In review     Awaiting code review
  Testing       Acceptance tests underway
  Blocked       Cannot proceed
  Done          All completion conditions met

### Recommended task fields

  Field                 Example
  --------------------- -----------------------
  ID                    M3-08
  Title                 Implement BEST_BY
  Milestone             M3
  Priority              P0
  Status                Testing
  Assignee              Developer
  Acceptance criteria   AC-M3-08-01
  Test cases            M3-T05, M3-T06
  Dependencies          M2 complete
  Evidence              CI run / pull request
  Estimated effort      Developer estimate

### Project KPIs

  KPI                                   Target
  ----------------------------------- --------
  P0 acceptance criteria passed           100%
  Critical calculation tests passed       100%
  Critical workflow tests passed          100%
  Unauthorized access tests passed        100%
  Open critical bugs                         0
  Historical score integrity              100%
  Automated test execution in CI          100%

------------------------------------------------------------------------

## 17. Suggested repository structure

Keep business logic independent of the user interface.

``` text
wro-platform/
├── apps/
│   ├── web/
│   │   ├── src/
│   │   │   ├── modules/
│   │   │   │   ├── events/
│   │   │   │   ├── teams/
│   │   │   │   ├── categories/
│   │   │   │   ├── scoring/
│   │   │   │   ├── rankings/
│   │   │   │   ├── scheduling/
│   │   │   │   ├── judging/
│   │   │   │   └── administration/
│   │   │   └── shared/
│   │   └── tests/
│   └── backend/
│       ├── migrations/
│       ├── hooks/
│       └── tests/
├── packages/
│   ├── scoring-engine/
│   ├── ranking-engine/
│   ├── scheduling-engine/
│   ├── domain-types/
│   └── validation/
├── e2e/
│   ├── registration/
│   ├── scoring/
│   ├── scheduling/
│   └── rankings/
├── docs/
│   ├── architecture/
│   ├── specifications/
│   ├── api/
│   └── test-plans/
└── docker-compose.yml
```

------------------------------------------------------------------------

## 18. Recommended implementation order

Do not begin by building the full dashboard or registration experience.
First validate the three riskiest parts of the application with vertical
slices.

### Vertical slice 1 --- Scoring prototype

-   Configure a category.
-   Create scoring criteria.
-   Evaluate a game score.
-   Verify additive, exclusive, deduction and conditional criteria.
-   Test invalid configurations.

### Vertical slice 2 --- Ranking prototype

-   Create three rounds.
-   Enter sample scores and times.
-   Verify ADD, MAX, MIN and DIFFERENCE.
-   Verify BEST_BY and points/time association.
-   Verify tie-breaking and calculation explanations.

### Vertical slice 3 --- Competition prototype

-   Create teams and tables.
-   Generate or manually create a schedule.
-   Assign a judge.
-   Execute and score a game.
-   Submit and finalize the result.
-   Verify the ranking updates correctly.

These prototypes validate the core domain model before significant
investment in the complete user interface.

------------------------------------------------------------------------

## 19. Key architectural decisions to resolve

The following questions should be settled before or during the relevant
implementation milestone:

1.  **Multiple games per round:** Can a team play multiple attempts in
    one round, with the round selecting the best, worst or sum of those
    attempts?
2.  **Team registration:** Can coaches register multiple teams under one
    account? *Superseded by M8-A: teams are imported, coaches have no
    accounts.*
3.  **Schedule generation:** Should the system support randomized
    assignments, balanced table distribution and predefined matchups?
4.  **Score approval:** Must every score require head-judge approval, or
    is approval configurable per category?
5.  **Ranking visibility:** Are provisional rankings publicly visible
    during competition?
6.  **Ruleset versioning:** Are categories versioned per competition
    year, with the ability to copy and modify a previous year's
    configuration?

Make these behaviours configurable where practical, while keeping the
initial implementation straightforward.

## 20. Primary implementation recommendation

Build and thoroughly test the scoring and ranking engines before
implementing the complete administration interface. They contain the
most complex business logic, and the rest of the application depends on
their correctness.

The first production milestone should be a complete vertical workflow:

**Register team → Schedule game → Assign judge → Score game → Validate
result → Calculate ranking.**

Once this works reliably, expand the platform with multi-day scheduling,
public displays, email communication and operational tooling.
