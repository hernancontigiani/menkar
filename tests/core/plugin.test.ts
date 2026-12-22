// Plan 33, decisions 7, 9 and 9b: the skills plugin Menkar passes to every Claude session.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { TOOL_NAMES } from '../../src/core/control/protocol'
import { quitPostText } from '../../src/core/orchestration/quit'

const PLUGIN = join(import.meta.dirname, '..', '..', 'plugin')
const SKILLS = ['distill', 'maintain', 'orchestrator', 'specialize', 'worker']

function skill(name: string): { frontmatter: Record<string, string>; body: string } {
  const text = readFileSync(join(PLUGIN, 'skills', name, 'SKILL.md'), 'utf8')
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text)
  if (!match) throw new Error(`${name}: no frontmatter`)
  const frontmatter: Record<string, string> = {}
  for (const line of (match[1] ?? '').split('\n')) {
    const at = line.indexOf(':')
    if (at > 0) frontmatter[line.slice(0, at).trim()] = line.slice(at + 1).trim()
  }
  return { frontmatter, body: match[2] ?? '' }
}

// Tools are written in backticks; anything there shaped like a tool name must be a real one.
const toolsNamed = (body: string) =>
  [...body.matchAll(/`([a-z]+(?:_[a-z]+)+|renew)`/g)].map((m) => m[1] ?? '')

describe("Menkar's skills plugin", () => {
  test('the manifest names the plugin "menkar"', () => {
    const manifest = JSON.parse(readFileSync(join(PLUGIN, '.claude-plugin', 'plugin.json'), 'utf8'))
    expect(manifest.name).toBe('menkar')
  })

  test('exactly five skills: orchestrator, worker, distill, specialize, maintain', () => {
    expect(readdirSync(join(PLUGIN, 'skills')).sort()).toEqual(SKILLS)
  })

  test.each(SKILLS)('%s: its name is its folder, it has a description, under 200 lines', (name) => {
    const { frontmatter, body } = skill(name)
    expect(frontmatter.name).toBe(name)
    expect(frontmatter.description?.length ?? 0).toBeGreaterThan(20)
    expect(body.split('\n').length).toBeLessThan(200)
  })

  // Detail beyond 200 lines goes to reference files beside SKILL.md (1.82): Markdown only, each
  // one named by SKILL.md, and every one it names present.
  test.each(SKILLS)('%s: its reference files exist and are named by SKILL.md', (name) => {
    const { body } = skill(name)
    const beside = readdirSync(join(PLUGIN, 'skills', name)).filter((f) => f !== 'SKILL.md')
    for (const file of beside) expect(file).toMatch(/^[a-z0-9-]+\.md$/)
    const named = [...body.matchAll(/`([a-z0-9-]+\.md)`/g)].map((m) => m[1] ?? '')
    for (const file of beside) expect(named).toContain(file)
    for (const file of named) expect(beside).toContain(file)
  })

  test.each(SKILLS)('%s names no session or project of this repository', (name) => {
    const { frontmatter, body } = skill(name)
    const folder = join(PLUGIN, 'skills', name)
    const references = readdirSync(folder)
      .filter((f) => f !== 'SKILL.md')
      .map((f) => readFileSync(join(folder, f), 'utf8'))
    const text = [frontmatter.description, body, ...references].join('\n')
    for (const word of [
      /\bset\b/,
      /\bb1\b/i,
      /\bb2\b/i,
      /\bccai\b/i,
      /\bagent-tablet\b/i,
      /\blaburomenos\b/i,
    ])
      expect(text).not.toMatch(word)
  })

  // Decision 1.84: each of Menkar's skills declares what earns a line in it.
  test.each(SKILLS)('%s declares its admission criterion', (name) => {
    expect(skill(name).body).toMatch(/^What earns a line here: /m)
  })

  test("the orchestrator names Menkar's four tools; distill names renew", () => {
    const orchestrator = toolsNamed(skill('orchestrator').body)
    expect(orchestrator.length).toBeGreaterThanOrEqual(4)
    for (const tool of ['start_session', 'renew', 'list_sessions', 'last_reply'])
      expect(orchestrator).toContain(tool)
    expect(toolsNamed(skill('distill').body)).toContain('renew')
  })

  // Decision 1.167: the human's away state is cleared by the orchestrator alone, which the skill
  // and the guide both say; a worker is never told of the tool.
  test('the orchestrator and the guide name human_back; the worker does not', () => {
    expect(toolsNamed(skill('orchestrator').body)).toContain('human_back')
    expect(toolsNamed(skill('worker').body)).not.toContain('human_back')
    const guide = readFileSync(join(PLUGIN, 'guide', 'orchestration-mode.md'), 'utf8')
    expect(toolsNamed(guide)).toContain('human_back')
    expect(TOOL_NAMES).toContain('human_back')
  })

  // Decision 1.181: setting it away is the orchestrator's alone too.
  test('the orchestrator and the guide name human_away; the worker does not', () => {
    expect(toolsNamed(skill('orchestrator').body)).toContain('human_away')
    expect(toolsNamed(skill('worker').body)).not.toContain('human_away')
    const guide = readFileSync(join(PLUGIN, 'guide', 'orchestration-mode.md'), 'utf8')
    expect(toolsNamed(guide)).toContain('human_away')
    expect(TOOL_NAMES).toContain('human_away')
  })

  // Decision 1.90: the orchestration mode's guide ships in the plugin, readable by any session.
  test('the guide names the four topic tools, only tools the server lists, and no project of this repository', () => {
    const guide = readFileSync(join(PLUGIN, 'guide', 'orchestration-mode.md'), 'utf8')
    const named = toolsNamed(guide)
    for (const tool of ['topic_add', 'topic_update', 'topic_close', 'topic_list', 'start_session'])
      expect(named).toContain(tool)
    for (const tool of named) expect(TOOL_NAMES).toContain(tool)
    for (const word of [/\bccai\b/i, /\blaburomenos\b/i, /\bagent-tablet\b/i])
      expect(guide).not.toMatch(word)
  })

  // Decision 1.113: the orchestrator adds and closes tasks, the worker reports on its own and never
  // closes it; the guide names every task tool.
  test('the task tools: the orchestrator adds and closes, the worker sets steps, reports and hands to review, the guide names all seven', () => {
    const folder = join(PLUGIN, 'skills', 'orchestrator')
    const orchestrator = toolsNamed(
      [
        skill('orchestrator').body,
        ...readdirSync(folder)
          .filter((f) => f !== 'SKILL.md')
          .map((f) => readFileSync(join(folder, f), 'utf8')),
      ].join('\n'),
    )
    for (const tool of ['task_add', 'task_close', 'task_star']) expect(orchestrator).toContain(tool)
    const worker = toolsNamed(skill('worker').body)
    for (const tool of ['task_steps', 'task_progress', 'task_review'])
      expect(worker).toContain(tool)
    for (const tool of ['task_add', 'task_close', 'task_star']) expect(worker).not.toContain(tool)
    const guide = toolsNamed(readFileSync(join(PLUGIN, 'guide', 'orchestration-mode.md'), 'utf8'))
    const tasks = TOOL_NAMES.filter((x) => x.startsWith('task_'))
    expect(tasks).toHaveLength(7)
    for (const tool of tasks) expect(guide).toContain(tool)
  })

  // Decisions 1.118–1.120 and 1.123: the orchestrator parks and resumes workers by name and sets the
  // cap only when the human asks; the guide tells the person the same; every tool named exists.
  test('workers per task: the orchestrator names park_session, resume_session and set_workers_cap, which exist; the guide names all three; a worker never distills an expert’s skill', () => {
    const folder = join(PLUGIN, 'skills', 'orchestrator')
    const files = readdirSync(folder).filter((f) => f !== 'SKILL.md')
    expect(files).toContain('workers.md')
    const workers = readFileSync(join(folder, 'workers.md'), 'utf8')
    const named = toolsNamed(workers).filter((x) => x !== 'waiting_on')
    for (const tool of ['start_session', 'park_session', 'resume_session', 'set_workers_cap'])
      expect(named).toContain(tool)
    for (const tool of named) expect(TOOL_NAMES).toContain(tool)
    expect(workers).toMatch(/`set_workers_cap` only when the human asks for it explicitly/)
    expect(skill('orchestrator').body).toMatch(/`task_star`[^.]*only when they ask/)
    expect(skill('orchestrator').body).toContain('`workers.md`')
    const guide = toolsNamed(readFileSync(join(PLUGIN, 'guide', 'orchestration-mode.md'), 'utf8'))
    for (const tool of ['park_session', 'resume_session', 'set_workers_cap'])
      expect(guide).toContain(tool)
    expect(skill('worker').body).toMatch(/never edit or distill it/)
  })

  test.each(SKILLS)('%s names only tools the MCP server lists', (name) => {
    for (const tool of toolsNamed(skill(name).body)) expect(TOOL_NAMES).toContain(tool)
  })

  // Decision 1.150: how the team talks is written once, in the team block (`plugin/team/`); a
  // skill that repeated it would drift from it.
  test.each(SKILLS)('%s holds no communication line: the team block carries them', (name) => {
    const texts = [skill(name).body, ...references(name)]
    const description = skill(name).frontmatter.description ?? ''
    if (name !== 'orchestrator') texts.push(description)
    else expect(description.replace('menkar:orchestrator', '')).not.toMatch(/load `menkar:/)
    for (const text of texts)
      for (const line of COMMUNICATION_LINES) expect(normalized(text)).not.toMatch(line)
  })

  // Decision 1.157 (S1): with the mode off a skill still reaches the protocol, through one pointer.
  test.each(['orchestrator', 'worker', 'distill'])(
    '%s points to the team block, else to the plugin’s team files',
    (name) => {
      expect(normalized(skill(name).body)).toContain(TEAM_POINTER)
    },
  )

  // Decision 1.152: specialize binds any project, so it names nothing of Menkar's.
  test('specialize is generic: no Menkar, no orchestrator, no SendMessage, no Menkar tool', () => {
    const { frontmatter, body } = skill('specialize')
    const text = [frontmatter.description, body, ...references('specialize')].join('\n')
    expect(text.length).toBeGreaterThan(1000)
    expect(text).not.toMatch(/menkar/i)
    expect(text).not.toMatch(/orchestrat/i)
    expect(text).not.toContain('SendMessage')
    for (const tool of TOOL_NAMES) expect(text).not.toContain(`\`${tool}\``)
  })

  // Decision 1.152: a session edits only the skills it maintains, never a read-only one.
  test('distill edits only the skills the session maintains', () => {
    const { body } = skill('distill')
    expect(body).toMatch(/read.only/)
    expect(body).toMatch(/maintain/)
  })

  // Decisions 1.148 (every request that needs more than a short answer is a task, to a consultant
  // too; waiting on something outside) and 1.149 (the horizon of deferred work): in SKILL.md, which
  // is always read, not in workers.md, read only when handing out.
  test('the orchestrator gives consultants tasks, sets outside waits as waiting, and reads the horizon of deferred work', () => {
    const body = normalized(skill('orchestrator').body)
    expect(body).toMatch(/to a worker, an expert or a consultant/)
    expect(body).toMatch(/a short question to a consultant needs none/)
    expect(body).toMatch(/waiting on something outside[^.]*waiting/)
    const workers = readFileSync(join(PLUGIN, 'skills', 'orchestrator', 'workers.md'), 'utf8')
    for (const horizon of ['tomorrow', 'in the future', 'another day']) {
      expect(body).toContain(horizon)
      expect(workers).not.toContain(horizon)
    }
  })

  // Decision 1.197: a session waiting on the orchestrator for the human's decision is a topic at
  // once, and the task waits on that topic, never on free text.
  test("the orchestrator raises a question for the human's decision as a topic, and the task waits on it", () => {
    const body = normalized(skill('orchestrator').body)
    expect(body).toMatch(/one for the human's decision is a topic at once/)
    expect(body).toMatch(/waiting_on becomes "topic N"/)
  })

  // Decision 1.169: the chat with the human is scarce; one topic at a time, the current one set to
  // discussing when taken up and the next made current on closing it; an event that needs nothing ends its
  // turn with a bare "·", since Claude Code answers a turn with no visible text by starting another.
  test('the orchestrator keeps the chat scarce, ends an empty event with "·", and takes one topic at a time', () => {
    const body = normalized(skill('orchestrator').body)
    expect(body).toMatch(/chat with the human is scarce/)
    expect(body).toMatch(/only when you need them now, inside the topic under discussion/)
    expect(body).toMatch(/needs nothing from them[^.]*no summary[^.]*"·"/)
    expect(body).toMatch(/One topic at a time/)
    expect(body).toMatch(/`topic_update` to discussing/)
    expect(body).toMatch(/show it once/)
    expect(body).toMatch(/`topic_close`[^.;]*then make the next one current/)
  })

  // Decision 1.174: distill is for a role skill with its boundaries and admission criterion; one
  // written without them goes through specialize first, which adds them, merging at step 0.
  test('a role skill without boundaries or a criterion goes through specialize, merged into at step 0; distill sends it there', () => {
    const specialize = skill('specialize')
    const description = normalized(specialize.frontmatter.description ?? '')
    expect(description).toMatch(
      /use the distill skill instead only if it has its boundaries and admission criterion/,
    )
    expect(description).toMatch(/one written without them[^.]*merge[^.]*step 0/)
    const step0 = normalized(specialize.body.split('## 1.')[0] ?? '')
    expect(step0).toMatch(/your own role skill[^.]*without (its )?boundaries[^.]*merge into it/i)
    const step1 = normalized(skill('distill').body.split('## 2.')[0] ?? '')
    expect(step1).toMatch(/no role[^.]*or no admission criterion[^.]*`menkar:specialize` first/)
    expect(step1).not.toMatch(/the base one holds/)
  })

  // Where the orchestrator's own status file lives is the project's to write down, and never the
  // files folder, which the human cleans by hand.
  test("the guide asks the project where the orchestrator's status file lives; never in $MENKAR_FILES", () => {
    const guide = normalized(readFileSync(join(PLUGIN, 'guide', 'orchestration-mode.md'), 'utf8'))
    const writesDown = guide.split('## What a project writes down for its orchestrator')[1] ?? ''
    expect(writesDown.split('## ')[0]).toMatch(/where the orchestrator keeps its own status file/)
    const locks = normalized(
      readFileSync(join(PLUGIN, 'skills', 'orchestrator', 'locks-and-environment.md'), 'utf8'),
    )
    expect(locks).toMatch(
      /Never in Menkar's files folder \(`\$MENKAR_FILES`\), which the human cleans by hand/,
    )
    // Decision 1.175: plan A, the repository; plan B, the private folder.
    expect(locks).toMatch(
      /version it in the project's repository; if they decline[^.]*`\$MENKAR_PRIVATE`/,
    )
    expect(normalized(writesDown)).toMatch(
      /versioned in the repository[^.]*if the human declines[^.;]*`\$MENKAR_PRIVATE`/,
    )
  })

  // Decision 1.247: the orchestrator renews by the ring's colours, which `list_sessions` names, so
  // its rule carries no percent: the thresholds stay the human's, in Menkar's settings.
  test('the orchestrator renews by the colours: context.md maps them, never stops for context, lets a last step finish', () => {
    const context = normalized(
      readFileSync(join(PLUGIN, 'skills', 'orchestrator', 'context.md'), 'utf8'),
    )
    expect(context).toMatch(/`warn` is yellow/)
    expect(context).toMatch(/`full` and `over` are red/)
    expect(context).toMatch(/[Nn]ever a stop for context alone/)
    expect(context).toMatch(/[Ee]xcept a worker in its task's last step/)
    expect(context).toMatch(/[Pp]ast yellow[^.]*first natural break/)
    expect(context).toMatch(/[Pp]ast red[^.]*as soon as possible/)
    expect(context).not.toMatch(/\d+ ?%|percent/)
    const body = normalized(skill('orchestrator').body)
    expect(body).toContain('`context.md`')
    expect(body).toMatch(/holds only the tasks to review and the sessions past yellow/)
  })

  // Decision 1.248 (D24): a parked worker resumes its whole context cold; one past the floor renews
  // first, its task in the handoff.
  test('a worker renews before it is parked', () => {
    const workers = normalized(
      readFileSync(join(PLUGIN, 'skills', 'orchestrator', 'workers.md'), 'utf8'),
    )
    expect(workers).toMatch(
      /[Bb]efore you park a worker past the floor[^.]*renew with its task in the handoff/,
    )
  })

  // Plan 50, block 7: the floor is read in list_sessions, and decision 1.250: the orchestrator
  // decides a waiting child's renew when the wait is reported; Menkar's cache line is the safety net.
  test('the floor is named where it is read; a long wait past it is decided when reported', () => {
    const workers = normalized(
      readFileSync(join(PLUGIN, 'skills', 'orchestrator', 'workers.md'), 'utf8'),
    )
    const context = normalized(
      readFileSync(join(PLUGIN, 'skills', 'orchestrator', 'context.md'), 'utf8'),
    )
    expect(workers).toMatch(/past the floor\*\* \(nudge_floor in `list_sessions`/)
    for (const text of [workers, context]) {
      expect(text).toMatch(
        /[Ww]hen a child reports a long wait\*\* \(`pr-approval`, `pr-merge`, a topic\) past the floor/,
      )
      expect(text).toMatch(/decide then[^.]*renew with its task in the handoff, or leave it/)
      expect(text).toMatch(/cache line[^.]*only the safety net/)
    }
    expect(context).toContain('`nudge_floor` in `list_sessions`')
  })

  // T20, decisions 1.256 and 1.258 (D8, D12): the procedure for a quit lives in quitting.md. A
  // session under the floor is left, a warm one over it renews, a cold one renews after the
  // restart, a working one reaches a safe point first, and the orchestrator calls quit_ready.
  test('quitting.md says a session under the floor is left, a warm one over it renews, a working one reaches a safe point first, and the orchestrator calls quit_ready', () => {
    const folder = join(PLUGIN, 'skills', 'orchestrator')
    const quitting = normalized(readFileSync(join(folder, 'quitting.md'), 'utf8'))
    expect(quitting).toContain('"[Menkar] Quit:"')
    expect(quitting).toMatch(/under `nudge_floor`, or a floor of 0\*\*: leave it/)
    expect(quitting).toMatch(
      /Over the floor, its `cache` warm with more than five minutes left\*\*: ask it to renew/,
    )
    expect(quitting).toMatch(
      /cold, null, or warm with five minutes or less\*\*: leave it\. It renews first thing after the restart/,
    )
    expect(quitting).toMatch(/First, a safe point\.\*\*.*Never ask it to cut work in half/)
    expect(quitting).toMatch(/Call `quit_ready`, then renew yourself\*\*/)
    // `list_sessions`' fields look like tool names.
    const fields = ['with_you', 'context_tokens', 'nudge_floor']
    const named = toolsNamed(quitting).filter((x) => !fields.includes(x))
    expect(named).toContain('quit_ready')
    for (const tool of named) expect(TOOL_NAMES).toContain(tool)
    expect(normalized(skill('orchestrator').body)).toMatch(
      /`quitting.md`: a post starting "\[Menkar\] Quit:"/,
    )
    expect(readFileSync(join(folder, 'workers.md'), 'utf8')).not.toMatch(/quit/i)
  })

  // Decision 1.270: the post for one project closing names a section, which the file has.
  test('quitting.md has the section the one-project post names', () => {
    const named = /quitting\.md says, in "([^"]+)"/.exec(quitPostText('project'))?.[1]
    expect(named).toBeDefined()
    const file = readFileSync(join(PLUGIN, 'skills', 'orchestrator', 'quitting.md'), 'utf8')
    expect(file.split('\n')).toContain(`## ${named}`)
    expect(normalized(skill('orchestrator').body)).toMatch(/`quitting\.md`:[^`]*close this project/)
  })

  // Decision 1.274: a question asked before a renew is in a conversation the human no longer sees.
  test("the orchestrator's handoff carries its unanswered questions, and the reload asks them again", () => {
    const context = normalized(
      readFileSync(join(PLUGIN, 'skills', 'orchestrator', 'context.md'), 'utf8'),
    )
    expect(context).toMatch(/every question to the human still unanswered, word for word/)
    expect(normalized(skill('orchestrator').body)).toMatch(
      /When you reload after a renew or a compaction\*\*, say only what changed, and end with what you wait for from the human: .{0,90}or that you wait for nothing/,
    )
  })

  // D19: a session told that its parent decides is also told the cache line may ask it.
  test("the worker's and the orchestrator's renewing lines name Menkar's cache line", () => {
    expect(normalized(skill('worker').body)).toContain(
      "a worker renews when told to, or when Menkar's cache line asks it",
    )
    expect(normalized(skill('orchestrator').body)).toMatch(/or when Menkar's cache line asks it/)
  })

  // Plan 50, D13 and D21 (1.246) completed by 1.252: a lesson for a skill a session does not
  // maintain goes to its lessons/ folder, one file each; the maintainer reads it when it distills;
  // with none, the orchestrator proposes a pass and the human grants the mark.
  test('the maintainer pass: lessons/ one file each, the mark the human’s, its callers name it', () => {
    const maintain = normalized(skill('maintain').body)
    expect(maintain).toContain('`<YYYY-MM-DD>-<session>.md`')
    expect(maintain).toMatch(/team instructions must say you maintain the skill/)
    expect(maintain).toMatch(/Only the human grants that/)
    expect(maintain).toMatch(/distill skill's \(steps 2 and 3\)/)
    expect(maintain).toMatch(/specialize skill's/)
    expect(maintain).toMatch(/Delete each lesson file you handled/)
    expect(maintain).toMatch(/do not renew unless you are told to/)
    const distill = normalized(skill('distill').body)
    expect(distill).toMatch(
      /skill you loaded read only\*\*: a file of its own in a `lessons\/` folder beside its `SKILL\.md` \(create it if missing\), `<YYYY-MM-DD>-<your name>\.md`/,
    )
    expect(distill).toMatch(
      /files in its `lessons\/` folder[^.]*judge each[^.]*into the skill only if it passes the criterion/,
    )
    expect(normalized(references('orchestrator').join('\n'))).toMatch(
      /lesson for that skill in the skill's `lessons\/` folder, which the maintainer reads when it distills/,
    )
    expect(normalized(skill('worker').body)).toMatch(
      /`lessons\/` folder beside its `SKILL\.md` \(create it if missing\), `<YYYY-MM-DD>-<your name>\.md`; name the file in your report/,
    )
    expect(normalized(skill('orchestrator').body)).toMatch(
      /`lessons\/` folder has files and no session maintains the skill\*\*, raise a topic[^.]*maintainer pass\. On the human's yes, start a fresh session[^.]*`menkar:maintain`; the human gives it the skill's maintainer mark/,
    )
  })

  test('no skill and not the guide says "keeper"; the guide gives consultants tasks', () => {
    const guide = readFileSync(join(PLUGIN, 'guide', 'orchestration-mode.md'), 'utf8')
    for (const text of [guide, ...SKILLS.flatMap((n) => [skill(n).body, ...references(n)])])
      expect(text).not.toMatch(/keeper/i)
    expect(guide).not.toContain('Consultants get no tasks')
  })
})

const COMMUNICATION_LINES = [
  /SendMessage/,
  /last message/i,
  /never by (an )?id/i,
  /wakes only/i,
  /load `menkar:/,
]

const TEAM_POINTER =
  'How the team talks: the "Your team in Menkar" section of your instructions; if you have none, read `team/common.md` and `team/claude.md` in Menkar\'s plugin folder (one level up from `skills/`).'

// A sentence wrapped over lines reads as one line.
const normalized = (text: string) => text.replace(/\s+/g, ' ')

function references(name: string): string[] {
  const folder = join(PLUGIN, 'skills', name)
  return readdirSync(folder)
    .filter((f) => f !== 'SKILL.md')
    .map((f) => readFileSync(join(folder, f), 'utf8'))
}
