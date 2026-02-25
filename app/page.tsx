'use client'

import React, { useState, useRef, useEffect, useCallback } from 'react'
import { callAIAgent, extractText } from '@/lib/aiAgent'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Skeleton } from '@/components/ui/skeleton'
import { Separator } from '@/components/ui/separator'
import { FiSend, FiPlus, FiMenu, FiBookmark, FiCopy, FiCheck, FiX, FiClock, FiTarget, FiTrendingUp, FiGrid, FiCompass, FiZap, FiLayers, FiChevronLeft, FiMessageSquare, FiSearch, FiStar, FiRefreshCw } from 'react-icons/fi'

// ─── Constants ───────────────────────────────────────────────────────────────

const AGENT_ID = '699eba5afb412608ab72353a'

const RESEARCH_TEMPLATES = [
  { id: 'competitor-audit', title: 'Competitor UI Audit', description: 'Analyze competitor product interfaces', icon: FiTarget, prompt: 'Perform a comprehensive UI audit of the top competitors in the [your product category] space. Compare their dashboard layouts, navigation patterns, key features, and design language. Present findings in a comparative table.' },
  { id: 'trend-scan', title: 'Design Trend Scan', description: 'Discover current UI/UX trends', icon: FiTrendingUp, prompt: 'Research the latest UI/UX design trends for [your product type] applications in 2024-2025. Cover visual design trends, interaction patterns, layout innovations, and emerging best practices. Include specific examples from leading products.' },
  { id: 'feature-comparison', title: 'Feature Comparison', description: 'Compare features across products', icon: FiGrid, prompt: 'Create a detailed feature comparison of the top 5-7 products in the [your product category] market. Include a feature matrix table covering core features, unique differentiators, pricing tiers, and target audience for each product.' },
  { id: 'best-practices', title: 'Best Practice Finder', description: 'Find UX best practices for your category', icon: FiCompass, prompt: 'Research and compile UX best practices for [your product type] applications. Cover onboarding flows, navigation patterns, data visualization, user engagement mechanisms, and accessibility standards. Include do\'s and don\'ts with real examples.' },
  { id: 'ideation', title: 'Ideation Brainstorm', description: 'Brainstorm innovative feature ideas', icon: FiZap, prompt: 'Brainstorm innovative feature ideas for a [your product concept] application. Research what cutting-edge products are doing in adjacent spaces, identify gaps in current market offerings, and suggest unique differentiating features with implementation considerations.' },
]

const SUGGESTED_PROMPTS = [
  'How do top project management tools handle onboarding?',
  'Compare the dashboard UIs of the top 5 habit tracking apps',
  'What are the latest design trends in fintech apps?',
]

// ─── Types ───────────────────────────────────────────────────────────────────

interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: Date
  isBookmarked: boolean
}

interface Session {
  id: string
  title: string
  messages: Message[]
  createdAt: Date
  agentSessionId: string
}

// ─── Markdown Renderer ──────────────────────────────────────────────────────

function formatInline(text: string): React.ReactNode {
  // Handle **bold**, *italic*, `code`, and [links](url)
  const parts: React.ReactNode[] = []
  let remaining = text
  let keyIdx = 0

  while (remaining.length > 0) {
    // Check for inline code
    const codeMatch = remaining.match(/^`([^`]+)`/)
    if (codeMatch) {
      parts.push(
        <code key={keyIdx++} className="px-1.5 py-0.5 rounded bg-muted text-sm font-mono text-accent">
          {codeMatch[1]}
        </code>
      )
      remaining = remaining.slice(codeMatch[0].length)
      continue
    }

    // Check for bold
    const boldMatch = remaining.match(/^\*\*(.+?)\*\*/)
    if (boldMatch) {
      parts.push(
        <strong key={keyIdx++} className="font-semibold text-foreground">
          {boldMatch[1]}
        </strong>
      )
      remaining = remaining.slice(boldMatch[0].length)
      continue
    }

    // Check for italic
    const italicMatch = remaining.match(/^\*(.+?)\*/)
    if (italicMatch) {
      parts.push(
        <em key={keyIdx++} className="italic">
          {italicMatch[1]}
        </em>
      )
      remaining = remaining.slice(italicMatch[0].length)
      continue
    }

    // Check for links
    const linkMatch = remaining.match(/^\[([^\]]+)\]\(([^)]+)\)/)
    if (linkMatch) {
      parts.push(
        <a key={keyIdx++} href={linkMatch[2]} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2 hover:text-accent transition-colors">
          {linkMatch[1]}
        </a>
      )
      remaining = remaining.slice(linkMatch[0].length)
      continue
    }

    // Take the next character as plain text
    const nextSpecial = remaining.slice(1).search(/[`*[]/)
    if (nextSpecial === -1) {
      parts.push(remaining)
      break
    } else {
      parts.push(remaining.slice(0, nextSpecial + 1))
      remaining = remaining.slice(nextSpecial + 1)
    }
  }

  return parts.length === 1 && typeof parts[0] === 'string' ? parts[0] : <>{parts}</>
}

function renderMarkdown(text: string): React.ReactNode {
  if (!text) return null

  const lines = text.split('\n')
  const elements: React.ReactNode[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]

    // Check for table (line with |)
    if (line.trim().startsWith('|') && line.trim().endsWith('|')) {
      const tableLines: string[] = []
      while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
        tableLines.push(lines[i])
        i++
      }
      if (tableLines.length >= 2) {
        const headerCells = tableLines[0].split('|').filter(c => c.trim() !== '')
        const separatorIdx = tableLines.findIndex(l => /^\|[\s\-:|]+\|$/.test(l.trim()))
        const dataStartIdx = separatorIdx >= 0 ? separatorIdx + 1 : 1
        const dataRows = tableLines.slice(dataStartIdx)

        elements.push(
          <div key={`table-${i}`} className="my-4 overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-muted/60">
                  {headerCells.map((cell, ci) => (
                    <th key={ci} className="px-4 py-2.5 text-left font-semibold text-foreground border-b border-border whitespace-nowrap">
                      {formatInline(cell.trim())}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {dataRows.map((row, ri) => {
                  const cells = row.split('|').filter(c => c.trim() !== '')
                  return (
                    <tr key={ri} className={ri % 2 === 0 ? 'bg-card' : 'bg-muted/30'}>
                      {cells.map((cell, ci) => (
                        <td key={ci} className="px-4 py-2 text-muted-foreground border-b border-border/50">
                          {formatInline(cell.trim())}
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )
      }
      continue
    }

    // Check for code block
    if (line.trim().startsWith('```')) {
      const codeLines: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i])
        i++
      }
      i++ // skip closing ```
      elements.push(
        <pre key={`code-${i}`} className="my-3 p-4 rounded-xl bg-muted/70 overflow-x-auto border border-border/50">
          <code className="text-sm font-mono text-foreground leading-relaxed">{codeLines.join('\n')}</code>
        </pre>
      )
      continue
    }

    // Headers
    if (line.startsWith('#### ')) {
      elements.push(<h5 key={`h4-${i}`} className="font-semibold text-sm mt-4 mb-1.5 text-foreground">{formatInline(line.slice(5))}</h5>)
      i++
      continue
    }
    if (line.startsWith('### ')) {
      elements.push(<h4 key={`h3-${i}`} className="font-semibold text-base mt-5 mb-2 text-foreground">{formatInline(line.slice(4))}</h4>)
      i++
      continue
    }
    if (line.startsWith('## ')) {
      elements.push(<h3 key={`h2-${i}`} className="font-bold text-lg mt-6 mb-2 text-foreground">{formatInline(line.slice(3))}</h3>)
      i++
      continue
    }
    if (line.startsWith('# ')) {
      elements.push(<h2 key={`h1-${i}`} className="font-bold text-xl mt-6 mb-3 text-foreground">{formatInline(line.slice(2))}</h2>)
      i++
      continue
    }

    // Horizontal rule
    if (/^[-*_]{3,}$/.test(line.trim())) {
      elements.push(<Separator key={`hr-${i}`} className="my-4" />)
      i++
      continue
    }

    // Unordered list
    if (line.match(/^\s*[-*+]\s/)) {
      const indent = line.search(/[^\s]/)
      const level = Math.floor(indent / 2)
      elements.push(
        <li key={`ul-${i}`} className={cn('text-sm leading-relaxed text-muted-foreground list-disc', level > 0 ? 'ml-8' : 'ml-5')} style={{ marginTop: '2px', marginBottom: '2px' }}>
          {formatInline(line.replace(/^\s*[-*+]\s/, ''))}
        </li>
      )
      i++
      continue
    }

    // Ordered list
    if (/^\s*\d+\.\s/.test(line)) {
      const indent = line.search(/[^\s]/)
      const level = Math.floor(indent / 2)
      elements.push(
        <li key={`ol-${i}`} className={cn('text-sm leading-relaxed text-muted-foreground list-decimal', level > 0 ? 'ml-8' : 'ml-5')} style={{ marginTop: '2px', marginBottom: '2px' }}>
          {formatInline(line.replace(/^\s*\d+\.\s/, ''))}
        </li>
      )
      i++
      continue
    }

    // Blockquote
    if (line.startsWith('> ')) {
      elements.push(
        <blockquote key={`bq-${i}`} className="my-2 pl-4 border-l-3 border-primary/40 italic text-sm text-muted-foreground">
          {formatInline(line.slice(2))}
        </blockquote>
      )
      i++
      continue
    }

    // Empty line
    if (!line.trim()) {
      elements.push(<div key={`sp-${i}`} className="h-2" />)
      i++
      continue
    }

    // Regular paragraph
    elements.push(
      <p key={`p-${i}`} className="text-sm leading-relaxed text-muted-foreground">
        {formatInline(line)}
      </p>
    )
    i++
  }

  return <div className="space-y-1">{elements}</div>
}

// ─── ErrorBoundary ──────────────────────────────────────────────────────────

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-muted-foreground mb-4 text-sm">{this.state.error}</p>
            <button
              onClick={() => this.setState({ hasError: false, error: '' })}
              className="px-4 py-2 bg-primary text-primary-foreground rounded-xl text-sm"
            >
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ─── Loading Skeleton ───────────────────────────────────────────────────────

function ResponseSkeleton() {
  return (
    <div className="flex gap-3 max-w-3xl">
      <div className="w-8 h-8 rounded-full bg-primary/20 flex-shrink-0 animate-pulse" />
      <div className="flex-1 space-y-3 pt-1">
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
        <div className="pt-2 space-y-2">
          <Skeleton className="h-20 w-full rounded-xl" />
        </div>
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-4 w-4/5" />
      </div>
    </div>
  )
}

// ─── Sidebar Template Card ──────────────────────────────────────────────────

function TemplateCard({ template, onClick }: { template: typeof RESEARCH_TEMPLATES[0]; onClick: () => void }) {
  const Icon = template.icon
  return (
    <button
      onClick={onClick}
      className="w-full text-left p-3 rounded-xl border border-transparent hover:border-border hover:bg-card/80 transition-all duration-200 group hover:shadow-sm"
    >
      <div className="flex items-start gap-2.5">
        <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0 mt-0.5 group-hover:bg-primary/20 transition-colors">
          <Icon className="w-3.5 h-3.5 text-primary" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground truncate">{template.title}</p>
          <p className="text-xs text-muted-foreground truncate">{template.description}</p>
        </div>
      </div>
    </button>
  )
}

// ─── Welcome Screen ─────────────────────────────────────────────────────────

function WelcomeScreen({ onPromptClick }: { onPromptClick: (prompt: string) => void }) {
  return (
    <div className="flex-1 flex items-center justify-center p-6">
      <div className="max-w-xl w-full text-center space-y-8">
        <div className="space-y-3">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-primary/10 mb-2">
            <FiLayers className="w-8 h-8 text-primary" />
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Welcome to ProductLens</h1>
          <p className="text-muted-foreground text-base leading-relaxed max-w-md mx-auto">
            Your AI-powered product research partner. Describe your product concept or select a research template to get started.
          </p>
        </div>

        <div className="space-y-3">
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Try a prompt</p>
          <div className="grid gap-3">
            {SUGGESTED_PROMPTS.map((prompt, idx) => (
              <button
                key={idx}
                onClick={() => onPromptClick(prompt)}
                className="w-full text-left p-4 rounded-xl border border-border bg-card/60 hover:bg-card hover:shadow-md hover:border-primary/30 transition-all duration-200 group"
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0 group-hover:bg-primary/15 transition-colors">
                    <FiSearch className="w-4 h-4 text-primary" />
                  </div>
                  <span className="text-sm text-foreground leading-snug">{prompt}</span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── Chat Message ───────────────────────────────────────────────────────────

function ChatMessage({
  message,
  onToggleBookmark,
  onCopy,
  copiedId,
  messageRef,
}: {
  message: Message
  onToggleBookmark: (id: string) => void
  onCopy: (id: string, content: string) => void
  copiedId: string | null
  messageRef?: React.RefObject<HTMLDivElement | null>
}) {
  if (message.role === 'user') {
    return (
      <div className="flex justify-end mb-4" ref={messageRef}>
        <div className="max-w-[75%] md:max-w-[60%]">
          <div className="bg-primary text-primary-foreground rounded-2xl rounded-br-md px-4 py-3 shadow-sm">
            <p className="text-sm leading-relaxed whitespace-pre-wrap">{message.content}</p>
          </div>
          <p className="text-[11px] text-muted-foreground mt-1.5 text-right">
            {message.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex gap-3 mb-6 max-w-full" ref={messageRef}>
      <div className="w-8 h-8 rounded-full bg-primary/15 flex items-center justify-center flex-shrink-0 mt-0.5">
        <FiLayers className="w-4 h-4 text-primary" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="bg-card border border-border rounded-2xl rounded-tl-md px-5 py-4 shadow-sm">
          <div className="prose-custom overflow-x-auto">{renderMarkdown(message.content)}</div>
          <div className="flex items-center gap-1 mt-4 pt-3 border-t border-border/50">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onToggleBookmark(message.id)}
              className={cn('h-8 w-8 p-0 rounded-lg transition-all', message.isBookmarked ? 'text-primary bg-primary/10 hover:bg-primary/20' : 'text-muted-foreground hover:text-foreground')}
            >
              {message.isBookmarked ? <FiStar className="w-4 h-4 fill-current" /> : <FiBookmark className="w-4 h-4" />}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onCopy(message.id, message.content)}
              className="h-8 w-8 p-0 rounded-lg text-muted-foreground hover:text-foreground"
            >
              {copiedId === message.id ? <FiCheck className="w-4 h-4 text-green-600" /> : <FiCopy className="w-4 h-4" />}
            </Button>
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground mt-1.5 ml-1">
          {message.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </p>
      </div>
    </div>
  )
}

// ─── Agent Status ───────────────────────────────────────────────────────────

function AgentStatusCard({ isActive }: { isActive: boolean }) {
  return (
    <div className="px-4 py-3 border-t border-border/50">
      <div className="flex items-center gap-2.5">
        <div className={cn('w-2 h-2 rounded-full flex-shrink-0 transition-colors', isActive ? 'bg-green-500 animate-pulse' : 'bg-muted-foreground/40')} />
        <div className="min-w-0">
          <p className="text-xs font-medium text-foreground truncate">ProductLens Research Agent</p>
          <p className="text-[10px] text-muted-foreground">Perplexity sonar-pro</p>
        </div>
      </div>
    </div>
  )
}

// ─── Sample Data ────────────────────────────────────────────────────────────

function createSampleData(): Session {
  const now = new Date()
  return {
    id: 'sample-session-1',
    title: 'Dashboard UI comparison for SaaS analytics tools',
    agentSessionId: 'sample-agent-session',
    createdAt: new Date(now.getTime() - 3600000),
    messages: [
      {
        id: 'sample-msg-1',
        role: 'user',
        content: 'Compare the dashboard UIs of the top 5 habit tracking apps',
        timestamp: new Date(now.getTime() - 3500000),
        isBookmarked: false,
      },
      {
        id: 'sample-msg-2',
        role: 'assistant',
        content: `## Top 5 Habit Tracking App Dashboard Comparison

### Overview

After analyzing the leading habit tracking applications, here's a comprehensive breakdown of their dashboard design approaches, interaction patterns, and key differentiators.

### Comparison Table

| App | Layout Style | Primary Color | Key Feature | Navigation |
|-----|-------------|---------------|-------------|------------|
| Habitica | Gamified RPG | Purple/Gold | Avatar & quests | Tab bar |
| Streaks | Minimalist | Dynamic colors | Ring progress | Single screen |
| Habitify | Card-based | Blue/White | Statistics focus | Side menu |
| Productive | Timeline | Gradient tones | Time blocks | Bottom nav |
| Done | List-based | Teal | Calendar view | Tab bar |

### Key Findings

**1. Visual Hierarchy**

All top apps prioritize *today's habits* as the primary view. Streaks uses a unique ring-based visualization that reduces cognitive load, while Habitica takes a completely different approach with gamification elements.

**2. Progress Indicators**

- **Streaks:** Circular completion rings (most visually distinctive)
- **Habitify:** Progress bars with percentage completion
- **Productive:** Color-coded time blocks
- **Done:** Simple checkmarks with streak counters
- **Habitica:** Health/experience bars (RPG-style)

**3. Data Visualization**

Most apps provide weekly/monthly charts. Habitify stands out with the most comprehensive statistics dashboard, offering heatmaps, completion rates, and trend lines.

### Recommendations

For a new habit tracking app, consider combining:
1. The simplicity of Streaks' ring progress indicators
2. Habitify's detailed analytics dashboard
3. Productive's time-block scheduling approach
4. A modern, clean design language with subtle animations

> The most successful apps balance simplicity with depth -- easy daily use with rich analytics for motivated users.`,
        timestamp: new Date(now.getTime() - 3400000),
        isBookmarked: true,
      },
      {
        id: 'sample-msg-3',
        role: 'user',
        content: 'What onboarding patterns do these apps use?',
        timestamp: new Date(now.getTime() - 3000000),
        isBookmarked: false,
      },
      {
        id: 'sample-msg-4',
        role: 'assistant',
        content: `## Onboarding Patterns in Top Habit Tracking Apps

### Common Patterns

All five apps share some fundamental onboarding elements, but differ significantly in execution:

### 1. Streaks
- **Approach:** Zero-friction onboarding
- **Steps:** App opens directly to main screen with 1-2 tooltip overlays
- **Unique:** No account creation required to start
- **Time to first value:** Under 30 seconds

### 2. Habitica
- **Approach:** Story-driven onboarding
- **Steps:** Character creation > Tutorial quest > First habit
- **Unique:** Gamified onboarding that doubles as the first engagement
- **Time to first value:** 2-3 minutes

### 3. Habitify
- **Approach:** Goal-setting wizard
- **Steps:** Select goals > Suggested habits > Customize schedule > Dashboard
- **Unique:** Pre-built habit templates organized by life area
- **Time to first value:** 1-2 minutes

### Best Practices Summary

| Pattern | Usage | Effectiveness |
|---------|-------|---------------|
| Progressive disclosure | 4/5 apps | High |
| Pre-built templates | 3/5 apps | Medium-High |
| Account-optional start | 2/5 apps | High |
| Interactive tutorial | 2/5 apps | Medium |
| Goal-first approach | 3/5 apps | High |

### Key Takeaway

The most effective onboarding flows prioritize **time to first value**. Apps that let users create their first habit within 60 seconds see significantly higher day-1 retention.`,
        timestamp: new Date(now.getTime() - 2900000),
        isBookmarked: false,
      },
    ],
  }
}

// ─── Main Page ──────────────────────────────────────────────────────────────

export default function Page() {
  // Session state
  const [sessions, setSessions] = useState<Session[]>([])
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null)
  const [inputValue, setInputValue] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [sampleDataOn, setSampleDataOn] = useState(false)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)

  // Refs
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const messageRefsMap = useRef<Map<string, React.RefObject<HTMLDivElement | null>>>(new Map())

  // Derived state
  const activeSession = sessions.find(s => s.id === activeSessionId) ?? null
  const activeMessages = activeSession?.messages ?? []
  const bookmarkedMessages = sessions.flatMap(s => s.messages.filter(m => m.isBookmarked))

  // Scroll to bottom on new messages
  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' })
    }
  }, [activeMessages.length, isLoading])

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 120) + 'px'
    }
  }, [inputValue])

  // Sample data toggle
  useEffect(() => {
    if (sampleDataOn) {
      const sample = createSampleData()
      setSessions(prev => {
        const hasSample = prev.some(s => s.id === 'sample-session-1')
        if (hasSample) return prev
        return [sample, ...prev]
      })
      setActiveSessionId('sample-session-1')
    } else {
      setSessions(prev => prev.filter(s => s.id !== 'sample-session-1'))
      setActiveSessionId(prev => prev === 'sample-session-1' ? null : prev)
    }
  }, [sampleDataOn])

  // Create new session
  const createNewSession = useCallback(() => {
    const newSession: Session = {
      id: crypto.randomUUID(),
      title: 'New Research',
      messages: [],
      createdAt: new Date(),
      agentSessionId: crypto.randomUUID(),
    }
    setSessions(prev => [newSession, ...prev])
    setActiveSessionId(newSession.id)
    setInputValue('')
    setMobileSidebarOpen(false)
  }, [])

  // Send message
  const sendMessage = useCallback(async (text: string) => {
    const trimmed = text.trim()
    if (!trimmed || isLoading) return

    let currentSessionId = activeSessionId

    // Auto-create session if none active
    if (!currentSessionId) {
      const newSession: Session = {
        id: crypto.randomUUID(),
        title: trimmed.slice(0, 50),
        messages: [],
        createdAt: new Date(),
        agentSessionId: crypto.randomUUID(),
      }
      setSessions(prev => [newSession, ...prev])
      currentSessionId = newSession.id
      setActiveSessionId(newSession.id)
    }

    const userMessage: Message = {
      id: crypto.randomUUID(),
      role: 'user',
      content: trimmed,
      timestamp: new Date(),
      isBookmarked: false,
    }

    // Add user message and set title if first message
    setSessions(prev =>
      prev.map(s => {
        if (s.id !== currentSessionId) return s
        const updated = { ...s, messages: [...s.messages, userMessage] }
        if (s.messages.length === 0) {
          updated.title = trimmed.slice(0, 50)
        }
        return updated
      })
    )

    setInputValue('')
    setIsLoading(true)
    setActiveAgentId(AGENT_ID)

    try {
      // Get the agent session id for this session
      const currentSession = sessions.find(s => s.id === currentSessionId)
      const agentSessionId = currentSession?.agentSessionId ?? crypto.randomUUID()

      const result = await callAIAgent(trimmed, AGENT_ID, { session_id: agentSessionId })

      let responseText = ''
      if (result.success && result.response) {
        responseText = result?.response?.result?.response ?? ''
        if (!responseText) {
          responseText = extractText(result.response)
        }
      }
      if (!responseText) {
        responseText = result.error || 'Sorry, I could not process your request. Please try again.'
      }

      const assistantMessage: Message = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: responseText,
        timestamp: new Date(),
        isBookmarked: false,
      }

      setSessions(prev =>
        prev.map(s => {
          if (s.id !== currentSessionId) return s
          return { ...s, messages: [...s.messages, assistantMessage] }
        })
      )
    } catch (err) {
      const errorMessage: Message = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: 'Research could not be completed. Please try rephrasing your question.',
        timestamp: new Date(),
        isBookmarked: false,
      }
      setSessions(prev =>
        prev.map(s => {
          if (s.id !== currentSessionId) return s
          return { ...s, messages: [...s.messages, errorMessage] }
        })
      )
    } finally {
      setIsLoading(false)
      setActiveAgentId(null)
    }
  }, [activeSessionId, isLoading, sessions])

  // Toggle bookmark
  const toggleBookmark = useCallback((messageId: string) => {
    setSessions(prev =>
      prev.map(s => ({
        ...s,
        messages: s.messages.map(m =>
          m.id === messageId ? { ...m, isBookmarked: !m.isBookmarked } : m
        ),
      }))
    )
  }, [])

  // Copy to clipboard
  const handleCopy = useCallback((messageId: string, content: string) => {
    navigator.clipboard.writeText(content).then(() => {
      setCopiedId(messageId)
      setTimeout(() => setCopiedId(null), 2000)
    }).catch(() => {
      // Silently fail
    })
  }, [])

  // Scroll to bookmarked message
  const scrollToMessage = useCallback((messageId: string) => {
    // Find which session contains this message
    const session = sessions.find(s => s.messages.some(m => m.id === messageId))
    if (session) {
      setActiveSessionId(session.id)
      setMobileSidebarOpen(false)
      // Delay to allow render, then scroll
      setTimeout(() => {
        const el = document.getElementById(`msg-${messageId}`)
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' })
          el.classList.add('ring-2', 'ring-primary/50')
          setTimeout(() => el.classList.remove('ring-2', 'ring-primary/50'), 2000)
        }
      }, 100)
    }
  }, [sessions])

  // Handle template click
  const handleTemplateClick = useCallback((prompt: string) => {
    setInputValue(prompt)
    setMobileSidebarOpen(false)
    if (textareaRef.current) {
      textareaRef.current.focus()
    }
  }, [])

  // Handle key down
  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage(inputValue)
    }
  }, [inputValue, sendMessage])

  // ─── Sidebar Content ───────────────────────────────────────────────

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="p-4 pb-3">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-primary/15 flex items-center justify-center">
              <FiLayers className="w-4 h-4 text-primary" />
            </div>
            <h1 className="text-base font-bold tracking-tight text-foreground">ProductLens</h1>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => { setSidebarOpen(false); setMobileSidebarOpen(false) }}
            className="h-8 w-8 p-0 rounded-lg text-muted-foreground hover:text-foreground md:flex hidden"
          >
            <FiChevronLeft className="w-4 h-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setMobileSidebarOpen(false)}
            className="h-8 w-8 p-0 rounded-lg text-muted-foreground hover:text-foreground md:hidden flex"
          >
            <FiX className="w-4 h-4" />
          </Button>
        </div>

        <Button
          onClick={createNewSession}
          className="w-full bg-primary text-primary-foreground hover:bg-primary/90 rounded-xl h-10 text-sm font-medium shadow-sm transition-all"
        >
          <FiPlus className="w-4 h-4 mr-2" />
          New Research
        </Button>
      </div>

      <ScrollArea className="flex-1">
        <div className="px-4 pb-4">
          {/* Templates Section */}
          <div className="mb-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2 px-1">Research Templates</p>
            <div className="space-y-0.5">
              {RESEARCH_TEMPLATES.map(template => (
                <TemplateCard
                  key={template.id}
                  template={template}
                  onClick={() => handleTemplateClick(template.prompt)}
                />
              ))}
            </div>
          </div>

          <Separator className="my-3" />

          {/* History Section */}
          <div className="mb-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2 px-1">Research History</p>
            {sessions.length === 0 ? (
              <p className="text-xs text-muted-foreground/60 px-1 py-2">No sessions yet. Start a new research!</p>
            ) : (
              <div className="space-y-0.5">
                {sessions.map(session => (
                  <button
                    key={session.id}
                    onClick={() => { setActiveSessionId(session.id); setMobileSidebarOpen(false) }}
                    className={cn(
                      'w-full text-left p-2.5 rounded-xl transition-all duration-200 group',
                      activeSessionId === session.id
                        ? 'bg-primary/10 border border-primary/20'
                        : 'hover:bg-card/80 border border-transparent'
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <FiMessageSquare className={cn('w-3.5 h-3.5 flex-shrink-0', activeSessionId === session.id ? 'text-primary' : 'text-muted-foreground')} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-foreground truncate">{session.title}</p>
                        <p className="text-[10px] text-muted-foreground flex items-center gap-1 mt-0.5">
                          <FiClock className="w-3 h-3" />
                          {session.createdAt.toLocaleDateString([], { month: 'short', day: 'numeric' })}
                          {' '}
                          {session.createdAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </p>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <Separator className="my-3" />

          {/* Bookmarks Section */}
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2 px-1">
              Bookmarks
              {bookmarkedMessages.length > 0 && (
                <span className="ml-1.5 inline-flex items-center justify-center w-4 h-4 rounded-full bg-primary/15 text-primary text-[9px] font-bold">
                  {bookmarkedMessages.length}
                </span>
              )}
            </p>
            {bookmarkedMessages.length === 0 ? (
              <p className="text-xs text-muted-foreground/60 px-1 py-2">No bookmarks yet. Star a response to save it here.</p>
            ) : (
              <div className="space-y-0.5">
                {bookmarkedMessages.map(msg => (
                  <button
                    key={msg.id}
                    onClick={() => scrollToMessage(msg.id)}
                    className="w-full text-left p-2.5 rounded-xl hover:bg-card/80 transition-all duration-200 group"
                  >
                    <div className="flex items-start gap-2">
                      <FiStar className="w-3.5 h-3.5 text-primary flex-shrink-0 mt-0.5 fill-current" />
                      <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                        {msg.content.slice(0, 100)}...
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </ScrollArea>

      {/* Agent Status */}
      <AgentStatusCard isActive={activeAgentId !== null} />
    </div>
  )

  // ─── Render ─────────────────────────────────────────────────────────

  return (
    <ErrorBoundary>
      <div className="min-h-screen h-screen bg-background text-foreground flex overflow-hidden font-sans">

        {/* Mobile sidebar overlay */}
        {mobileSidebarOpen && (
          <div
            className="fixed inset-0 bg-black/30 z-40 md:hidden"
            onClick={() => setMobileSidebarOpen(false)}
          />
        )}

        {/* Sidebar - Desktop */}
        <div
          className={cn(
            'hidden md:flex flex-col h-full border-r border-border/60 bg-card/50 backdrop-blur-2xl transition-all duration-300 flex-shrink-0',
            sidebarOpen ? 'w-[280px]' : 'w-0 overflow-hidden border-r-0'
          )}
        >
          {sidebarOpen && sidebarContent}
        </div>

        {/* Sidebar - Mobile */}
        <div
          className={cn(
            'fixed inset-y-0 left-0 z-50 w-[300px] flex flex-col bg-card/95 backdrop-blur-2xl border-r border-border/60 shadow-2xl transition-transform duration-300 md:hidden',
            mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'
          )}
        >
          {sidebarContent}
        </div>

        {/* Main workspace */}
        <div className="flex-1 flex flex-col min-w-0 h-full">
          {/* Header */}
          <div className="flex items-center justify-between px-4 md:px-6 h-14 border-b border-border/60 bg-card/30 backdrop-blur-xl flex-shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              {!sidebarOpen && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSidebarOpen(true)}
                  className="hidden md:flex h-8 w-8 p-0 rounded-lg text-muted-foreground hover:text-foreground"
                >
                  <FiMenu className="w-4 h-4" />
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setMobileSidebarOpen(true)}
                className="md:hidden h-8 w-8 p-0 rounded-lg text-muted-foreground hover:text-foreground"
              >
                <FiMenu className="w-4 h-4" />
              </Button>
              <h2 className="text-sm font-semibold text-foreground truncate">
                {activeSession?.title ?? 'ProductLens Research'}
              </h2>
            </div>
            <div className="flex items-center gap-3 flex-shrink-0">
              {bookmarkedMessages.length > 0 && (
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <FiBookmark className="w-3.5 h-3.5" />
                  <span>{bookmarkedMessages.length}</span>
                </div>
              )}
              {/* Sample Data Toggle */}
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-muted-foreground hidden sm:inline">Sample Data</span>
                <button
                  onClick={() => setSampleDataOn(prev => !prev)}
                  className={cn(
                    'relative inline-flex h-5 w-9 items-center rounded-full transition-colors duration-200 focus-visible:outline-none',
                    sampleDataOn ? 'bg-primary' : 'bg-muted'
                  )}
                >
                  <span
                    className={cn(
                      'inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform duration-200',
                      sampleDataOn ? 'translate-x-[18px]' : 'translate-x-[3px]'
                    )}
                  />
                </button>
              </div>
            </div>
          </div>

          {/* Messages area */}
          <div className="flex-1 overflow-y-auto">
            {activeMessages.length === 0 && !isLoading ? (
              <WelcomeScreen onPromptClick={(prompt) => sendMessage(prompt)} />
            ) : (
              <div className="max-w-3xl mx-auto px-4 md:px-6 py-6">
                {activeMessages.map(msg => (
                  <div key={msg.id} id={`msg-${msg.id}`} className="transition-all duration-300 rounded-2xl">
                    <ChatMessage
                      message={msg}
                      onToggleBookmark={toggleBookmark}
                      onCopy={handleCopy}
                      copiedId={copiedId}
                    />
                  </div>
                ))}

                {isLoading && (
                  <div className="mb-6">
                    <ResponseSkeleton />
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>
            )}
          </div>

          {/* Input bar */}
          <div className="border-t border-border/60 bg-card/30 backdrop-blur-xl px-4 md:px-6 py-3 flex-shrink-0">
            <div className="max-w-3xl mx-auto">
              <div className="flex items-end gap-2 bg-card border border-border rounded-2xl px-4 py-2 shadow-sm focus-within:ring-2 focus-within:ring-primary/30 focus-within:border-primary/40 transition-all">
                <textarea
                  ref={textareaRef}
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Describe your product or ask a research question..."
                  rows={1}
                  className="flex-1 bg-transparent border-0 outline-none resize-none text-sm leading-relaxed text-foreground placeholder:text-muted-foreground/60 py-1.5 max-h-[120px]"
                />
                <Button
                  onClick={() => sendMessage(inputValue)}
                  disabled={!inputValue.trim() || isLoading}
                  size="sm"
                  className="h-8 w-8 p-0 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-40 flex-shrink-0 transition-all"
                >
                  {isLoading ? (
                    <FiRefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <FiSend className="w-4 h-4" />
                  )}
                </Button>
              </div>
              <p className="text-[10px] text-muted-foreground/50 text-center mt-2">
                Press Enter to send, Shift+Enter for new line
              </p>
            </div>
          </div>
        </div>
      </div>
    </ErrorBoundary>
  )
}
