import { OUTSIDE_WAITS, REVIEW_WAITERS } from '../orchestration/taskState'
import {
  CALLABLE_TOOL_NAMES,
  type Caller,
  type ControlAnswer,
  PLAIN_SHAPE,
  type ServerShape,
  TOOL_NAMES,
  type ToolName,
} from './files'

export { TOOL_NAMES }

// The MCP methods Claude Code sends, answered by hand: initialize, tools/list and tools/call.
// Anything else with an id is "method not found", which Claude Code takes in its stride (it
// probes with `server/discover` first); a notification gets no answer.

export const NO_PANE = "Menkar's tools work only in a session Menkar started in one of its tabs."
const UNKNOWN_TOOL = 'Menkar has no tool by that name.'

interface Tool {
  readonly name: string
  readonly description: string
  readonly inputSchema: {
    readonly type: 'object'
    readonly properties: object
    readonly required?: readonly string[]
  }
}

const TOOLS: readonly (Tool & { name: ToolName })[] = [
  {
    name: 'renew',
    description:
      "Ends this session once the current turn is over and starts a fresh one in the same Menkar tab, with the same name; this conversation becomes its earlier conversation. Use it when your task is done and its lessons are saved. Optionally give the fresh session's first prompt.",
    inputSchema: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: "The fresh session's first prompt." },
      },
    },
  },
  {
    name: 'start_session',
    description:
      "Starts a new Claude Code session in your Menkar project, without taking the focus. A worker you start runs in the background, with no tab of its own, until the human opens it; any other session gets a tab after yours. You become its parent: Menkar tells you when it waits at a permission prompt or finishes a turn. Its name, unique among the project's running sessions, is how you address it.",
    inputSchema: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: "The session's name; with task, Menkar names it and it may be omitted.",
        },
        task: {
          type: 'integer',
          description:
            "A task's number: Menkar names the session <project>-t<number> and assigns it the task. Only a task with no assignee.",
        },
        topic: {
          type: 'integer',
          description:
            "An open topic's number: the session is started for that topic, reports to you and is no worker; park it when the topic is settled. Not with task or loose.",
        },
        prompt: { type: 'string', description: 'Its first prompt.' },
        prompt_file: {
          type: 'string',
          description: 'An absolute path to a file holding its first prompt, instead of prompt.',
        },
        remote_control: { type: 'boolean', description: 'Turn Remote Control on for it.' },
        group: { type: 'string', description: 'An existing group of the project to put it in.' },
        model: {
          type: 'string',
          description:
            "The model the new session runs, as the agent names it, e.g. a smaller one for a generalist worker; omit it for the user's default.",
        },
        loose: {
          type: 'boolean',
          description:
            'Start it with no parent, as a consultant: Menkar never wakes you for it and its tab is never read only.',
        },
        role: {
          type: 'string',
          description:
            "The role label it is born with, as the human's Configure role… sets it; no tool changes it later.",
        },
        folder: {
          type: 'string',
          description:
            "An absolute path: the folder it starts in, one of the project's folders (its sessions' folders and the ones the human added), e.g. another repository. Omit it to start in your own folder.",
        },
      },
    },
  },
  {
    name: 'list_sessions',
    description:
      "Lists the running sessions of your Menkar project: name, id, shown state (working, blocked, idle, done), context used (percent, tokens, and its level: ok, warn, full), last activity, whether its prompt cache is still warm, parent and its folder; in the orchestration mode also its role, marks and the skills the human set for it. not_running counts the sessions left out. Also the project's folders (folders), where start_session { folder } may start a session.",
    inputSchema: {
      type: 'object',
      properties: {
        all: {
          type: 'boolean',
          description:
            'Also the stopped sessions, hidden ones aside, as short rows: name, role, parent, parked, context, context_tokens, folder.',
        },
        hidden: {
          type: 'boolean',
          description: 'Also the hidden sessions, in full; implies all.',
        },
      },
    },
  },
  {
    name: 'last_reply',
    description:
      "Returns the last reply of a session of your Menkar project, by its name: a worker's report is its last message. At most 20,000 characters.",
    inputSchema: {
      type: 'object',
      properties: { name: { type: 'string', description: "The session's name." } },
      required: ['name'],
    },
  },
  {
    name: 'topic_add',
    description:
      "Adds a topic for the human to your Menkar project's open topics, shown in Menkar's sidebar; you are recorded as who raised it, and its number is returned.",
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'A short title.' },
        context: { type: 'string', description: 'What the human needs to know to decide.' },
        blocking: { type: 'boolean', description: 'Work waits on it.' },
        task: { type: 'integer', description: 'The number of the task it belongs to, if any.' },
      },
      required: ['title', 'context'],
    },
  },
  {
    name: 'topic_update',
    description:
      'Changes an open topic of your Menkar project by its number: its title, context, whether it blocks, or its status (open or discussing).',
    inputSchema: {
      type: 'object',
      properties: {
        number: { type: 'integer', description: "The topic's number." },
        title: { type: 'string' },
        context: { type: 'string' },
        blocking: { type: 'boolean' },
        status: { type: 'string', enum: ['open', 'discussing'] },
      },
      required: ['number'],
    },
  },
  {
    name: 'topic_close',
    description:
      'Closes a topic of your Menkar project by its number, keeping the decision taken so it can be looked up later.',
    inputSchema: {
      type: 'object',
      properties: {
        number: { type: 'integer', description: "The topic's number." },
        decision: { type: 'string', description: 'What was decided.' },
      },
      required: ['number', 'decision'],
    },
  },
  {
    name: 'topic_list',
    description:
      "Lists your Menkar project's open topics, those of ★ tasks first, then blocking ones: number, title, who raised it, whether it blocks, status and context; with all, the closed ones too, with their decision.",
    inputSchema: {
      type: 'object',
      properties: {
        all: { type: 'boolean', description: 'Include closed topics and their decisions.' },
      },
    },
  },
  {
    name: 'adopt_session',
    description:
      'Makes a session of your Menkar project your child, so Menkar tells you when it waits, ends its turn without a report, or sets its task to review. Only the orchestrator, in the orchestration mode; call it only when the human asks for it explicitly.',
    inputSchema: {
      type: 'object',
      properties: { name: { type: 'string', description: "The session's name." } },
      required: ['name'],
    },
  },
  {
    name: 'task_add',
    description:
      "Adds a task to your Menkar project and returns its number; name that number in the session's handoff. Assign it to a session by its name, or leave it unassigned and start its worker with start_session's task. Only the orchestrator, in the orchestration mode. The task starts queued; its assignee splits it into steps.",
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'A short title.' },
        assignee: { type: 'string', description: 'The name of the session that does it.' },
        star: { type: 'boolean', description: 'Mark it urgent with the ★, when the human asks.' },
      },
      required: ['title'],
    },
  },
  {
    name: 'task_steps',
    description:
      'Splits a task assigned to you into 3 to 7 short steps; it goes in progress at step 1. Only its assignee.',
    inputSchema: {
      type: 'object',
      properties: {
        number: { type: 'integer', description: "The task's number." },
        steps: { type: 'array', items: { type: 'string' }, description: '3 to 7 short lines.' },
      },
      required: ['number', 'steps'],
    },
  },
  {
    name: 'task_progress',
    description: `Reports where a task assigned to you is: the step it is at and a one-line note. With waiting_on it is waiting: on an open topic of your project ("topic 4"), one of its sessions by name, or something outside (${OUTSIDE_WAITS.join(', ')}), with any detail in waiting_note. A wait on the human goes through ask. Without it, in progress. Only its assignee.`,
    inputSchema: {
      type: 'object',
      properties: {
        number: { type: 'integer', description: "The task's number." },
        step: { type: 'integer', description: 'The step it is at now, from 1; omit to keep it.' },
        note: { type: 'string', description: 'One line: where it is.' },
        waiting_on: {
          type: 'string',
          description: `What it waits on: "topic 4", a session's name, or ${OUTSIDE_WAITS.join(', ')}.`,
        },
        waiting_note: { type: 'string', description: "One line beside it, e.g. the build's name." },
      },
      required: ['number', 'note'],
    },
  },
  {
    name: 'task_review',
    description:
      "Says a task assigned to you is done and ready for the orchestrator to review; only the orchestrator closes it. At your turn's end it wakes the orchestrator. Only its assignee, who says whom it waits on: the orchestrator by default, the human, or a PR's approval or merge. The orchestrator may call it on a task in To review to change only whom it waits on.",
    inputSchema: {
      type: 'object',
      properties: {
        number: { type: 'integer', description: "The task's number." },
        note: {
          type: 'string',
          description: "One line: what to look at. The assignee's is required.",
        },
        waiting_on: {
          type: 'string',
          enum: [...REVIEW_WAITERS],
          description: 'Whom it waits on; omitted, the orchestrator.',
        },
        waiting_note: { type: 'string', description: "One line beside it, e.g. the PR's number." },
      },
      required: ['number'],
    },
  },
  {
    name: 'task_close',
    description:
      'Closes a task of your Menkar project after reviewing it, as done or dropped. Only the orchestrator, in the orchestration mode.',
    inputSchema: {
      type: 'object',
      properties: {
        number: { type: 'integer', description: "The task's number." },
        outcome: { type: 'string', enum: ['done', 'dropped'] },
      },
      required: ['number', 'outcome'],
    },
  },
  {
    name: 'task_list',
    description:
      "Lists your Menkar project's open tasks, ★ first: number, title, assignee, state, step and note, with the steps; with all, the closed ones too.",
    inputSchema: {
      type: 'object',
      properties: {
        all: { type: 'boolean', description: 'Include closed tasks.' },
      },
    },
  },
  {
    name: 'task_star',
    description:
      "Sets (true) or removes (false) the ★ of an open task of your Menkar project: a ★ task's reports and topics come first. Only the orchestrator, in the orchestration mode, and only when the human asks for it explicitly.",
    inputSchema: {
      type: 'object',
      properties: {
        number: { type: 'integer', description: "The task's number." },
        star: { type: 'boolean', description: 'true sets the ★, false removes it.' },
      },
      required: ['number', 'star'],
    },
  },
  {
    name: 'set_workers_cap',
    description:
      'Sets how many workers your Menkar project runs at once: started or resumed sessions you are the parent of, with no role. Null for any number. Only the orchestrator, in the orchestration mode, and only when the human asks for it explicitly.',
    inputSchema: {
      type: 'object',
      properties: {
        cap: {
          type: ['integer', 'null'],
          description: 'A whole number from 1, or null for any number.',
        },
      },
    },
  },
  {
    name: 'human_back',
    description:
      "Clears the human's away state in Menkar: they are back. Only the orchestrator, in the orchestration mode, and only when the human has said explicitly that they are back.",
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'human_away',
    description:
      'Marks the human away in Menkar, as their own switch does. Only the orchestrator, in the orchestration mode, and only when the human has said explicitly that they are leaving or want to be marked away.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'park_session',
    description:
      'Parks a worker you started whose task waits long (a PR under review): once its turn is over Menkar hangs it up, as Stop does, keeping its transcript, and marks it parked; resume it with resume_session when the wait ends. Only the orchestrator, for a worker with no role whose current task is waiting, or in To review waiting on a PR.',
    inputSchema: {
      type: 'object',
      properties: { name: { type: 'string', description: "The worker's name." } },
      required: ['name'],
    },
  },
  {
    name: 'resume_session',
    description:
      'Resumes a parked or stopped session of your Menkar project by its name, with its conversation, without taking the focus: a worker runs in the background, with no tab of its own, until the human opens it; any other session gets a tab after yours; the optional prompt is its first message, e.g. what came back on its task. Only the orchestrator.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: "The session's name." },
        prompt: { type: 'string', description: 'Its first message once resumed.' },
      },
      required: ['name'],
    },
  },
  {
    name: 'trash_files',
    description:
      "Moves files and folders of your Menkar project's files folder to the system's trash, by their names in that folder (no paths); a folder goes whole. Answers which were trashed and which were not. Only the orchestrator, in the orchestration mode; a name outside the files folder, a link or a dotfile is refused.",
    inputSchema: {
      type: 'object',
      properties: {
        names: {
          type: 'array',
          items: { type: 'string' },
          description:
            "File or folder names in the project's files folder, e.g. menkar-t9-login.png.",
        },
      },
      required: ['names'],
    },
  },
  {
    name: 'ask',
    description:
      'Asks your parent session in Menkar a question now, as a message it sees at once. It does not wait for the answer, which comes later as a message from your parent: go on with what does not depend on it, or set your task waiting on your parent with task_progress and end your turn. Says whether the question was sent.',
    inputSchema: {
      type: 'object',
      properties: {
        question: {
          type: 'string',
          description:
            'The question, at most 2,000 characters; put longer details in a file and name its path.',
        },
      },
      required: ['question'],
    },
  },
  {
    name: 'inbox',
    description:
      "Gives the events Menkar kept for you since you last read them, oldest first, and empties your inbox; the human did not write them. They also reach you with your next prompt. Only the orchestrator, in the orchestration mode; call it when your inbox's last line says to.",
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'quit_ready',
    description:
      "Tells Menkar your project's sessions are ready, after Menkar posted that the human wants to quit Menkar or to close this project: call it once you followed your orchestrator skill's quitting.md, then renew yourself if it says so, or end your turn. For a quit, Menkar quits once every orchestrator is ready and none of your sessions is mid-turn, mid-renew or starting; for this project alone, it then stops your workers and tells the human. Only the orchestrator, while Menkar is preparing one of the two.",
    inputSchema: { type: 'object', properties: {} },
  },
]

// Listed only to a caller some installed agent cannot be reached from by its own messaging.
const SEND_MESSAGE: Tool = {
  name: 'send_message',
  description:
    "Sends a message to another session of your Menkar project, by its name, waking it if it is idle: for a session your agent's own messaging cannot reach, such as one run by another coding agent. Menkar refuses it where your own messaging reaches the session; use that instead. The message reaches it as Menkar's, naming you, and its reply comes back the same way.",
  inputSchema: {
    type: 'object',
    properties: {
      name: { type: 'string', description: "The session's name." },
      text: { type: 'string', description: 'The message.' },
    },
    required: ['name', 'text'],
  },
}

// Listed only to a caller whose agent is given its skills' text here rather than as files.
const LOAD_SKILL: Tool = {
  name: 'load_skill',
  description:
    'Gives the text of a skill your team instructions name, by its name, with the folder its files are in; follow it as written. Read only.',
  inputSchema: {
    type: 'object',
    properties: {
      name: { type: 'string', description: "The skill's name, as your instructions write it." },
    },
    required: ['name'],
  },
}

const agentProperty = (agents: readonly string[]) => ({
  type: 'string',
  enum: [...agents],
  description: "The coding agent it runs; omit it for your own session's agent.",
})

// The tools this caller is shown: everyone's, with start_session's agent once there is a choice,
// and send_message and load_skill where its shape says.
export function toolsFor(shape: ServerShape): readonly Tool[] {
  const tools: Tool[] = TOOLS.map((tool) =>
    tool.name === 'start_session' && shape.agents.length >= 2
      ? {
          ...tool,
          inputSchema: {
            ...tool.inputSchema,
            properties: { ...tool.inputSchema.properties, agent: agentProperty(shape.agents) },
          },
        }
      : tool,
  )
  if (shape.sendMessage) tools.push(SEND_MESSAGE)
  if (shape.loadSkill) tools.push(LOAD_SKILL)
  return tools
}

export interface ServerContext {
  readonly pane: string | null
  // The `_meta` key a tool call names its session under, for a server that serves many sessions.
  readonly callerMeta?: string | null
  // What this caller is offered; without it, the list every caller had before.
  readonly shape?: () => Promise<ServerShape>
  call(tool: ToolName, args: Record<string, unknown>, caller?: Caller): Promise<ControlAnswer>
}

// The pane the server was started for, or the session the call's `_meta` names; null for neither.
export function callerOf(
  pane: string | null,
  callerMeta: string | null | undefined,
  meta: unknown,
): Caller | null {
  if (pane) return { pane }
  if (!callerMeta || !isObject(meta)) return null
  const id = meta[callerMeta]
  return typeof id === 'string' && id !== '' ? { agentSession: { meta: callerMeta, id } } : null
}

interface Message {
  readonly id?: unknown
  readonly method?: unknown
  readonly params?: unknown
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isTool = (name: unknown): name is ToolName =>
  typeof name === 'string' && (CALLABLE_TOOL_NAMES as readonly string[]).includes(name)

const toolResult = (answer: ControlAnswer) => ({
  content: [{ type: 'text', text: answer.text }],
  ...(answer.ok ? {} : { isError: true }),
})

export async function answer(message: Message, ctx: ServerContext): Promise<object | null> {
  if (message.id === undefined) return null
  const reply = (result: object) => ({ jsonrpc: '2.0', id: message.id, result })
  const params = isObject(message.params) ? message.params : {}
  switch (message.method) {
    case 'initialize': {
      const shape = (await ctx.shape?.()) ?? PLAIN_SHAPE
      return reply({
        protocolVersion:
          typeof params.protocolVersion === 'string' ? params.protocolVersion : '2025-06-18',
        capabilities: { tools: shape.listChanged ? { listChanged: true } : {} },
        serverInfo: { name: 'menkar', version: '1' },
      })
    }
    case 'ping':
      return reply({})
    case 'tools/list':
      return reply({ tools: toolsFor((await ctx.shape?.()) ?? PLAIN_SHAPE) })
    case 'tools/call': {
      const caller = callerOf(ctx.pane, ctx.callerMeta, params._meta)
      if (!caller) return reply(toolResult({ ok: false, text: NO_PANE }))
      if (!isTool(params.name)) return reply(toolResult({ ok: false, text: UNKNOWN_TOOL }))
      const args = isObject(params.arguments) ? params.arguments : {}
      return reply(toolResult(await ctx.call(params.name, args, caller)))
    }
    default:
      return {
        jsonrpc: '2.0',
        id: message.id,
        error: { code: -32601, message: 'Method not found' },
      }
  }
}
