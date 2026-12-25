'use client'

import { useEffect, useState, useTransition, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowRight, ChevronDown, Loader2, Search, SlidersHorizontal, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { DateFilterInput } from '@/components/shared/date-filter-input'
import {
  actionFilters,
  actionHref,
  clearActionFilters,
  filterChips,
  priorities,
  statuses,
} from '@/features/actions/filters'
import type { ActionFilters } from '@/features/actions/types'

interface View {
  id: string
  title: string
  detail: string
  href: string
  count: number
}

export function ActionViews({ views, active, allHref }: { views: View[]; active?: string; allHref: string }) {
  const [open, setOpen] = useState(false)
  const selected = views.find(v => v.id === active)
  const other = selected && !['my_work', 'my_team'].includes(selected.id)
  const option = (view: View) => (
    <Link
      key={view.id}
      href={view.href}
      prefetch={false}
      scroll={false}
      title={view.detail}
      aria-current={active === view.id ? 'page' : undefined}
      onClick={() => setOpen(false)}
      className="action-view"
    >
      {view.title} <span>{view.count}</span>
    </Link>
  )
  return (
    <nav aria-label="Action views">
      <div className="flex gap-2 xl:hidden">
        <div className="action-switch" data-view={active}>
          {views.slice(0, 2).map(option)}
        </div>
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <button className="action-view" type="button" aria-label="Choose action view" data-selected={!!other}>
              Views <ChevronDown size={16} aria-hidden />
            </button>
          </SheetTrigger>
          <SheetContent side="bottom" className="px-4 pt-5">
            <SheetTitle className="workspace-title pr-10">Action views</SheetTitle>
            <SheetDescription className="mb-4 mt-1">
              Choose a list or change the order of the results.
            </SheetDescription>
            <div className="grid gap-2 sm:grid-cols-2">
              <Link
                href={allHref}
                scroll={false}
                onClick={() => setOpen(false)}
                className="action-view"
                aria-current={!active ? 'page' : undefined}
              >
                All actions
              </Link>
              {views.map(option)}
            </div>
          </SheetContent>
        </Sheet>
      </div>
      <div className="hidden flex-wrap gap-2 xl:flex">
        <Link className="action-view" href={allHref} scroll={false} aria-current={!active ? 'page' : undefined}>
          All actions
        </Link>
        {views.map(option)}
      </div>
    </nav>
  )
}

type Options = { value: string; label: string }[]
type FilterProps = {
  filters: ActionFilters
  questions: Options
  view: string
  assignee?: string | null
  count: number
}

function Refinements({ filters, questions }: Pick<FilterProps, 'filters' | 'questions'>) {
  return (
    <>
      <label className="min-w-0 xl:col-span-2">
        Audit question
        <select name="store_question" defaultValue={filters.store_question || ''}>
          <option value="">All store questions</option>
          {questions.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Action status
        <select name="status" defaultValue={filters.status || ''}>
          <option value="">All statuses</option>
          {Object.entries(statuses).map(([id, label]) => (
            <option value={id} key={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Action priority
        <select name="priority" defaultValue={filters.priority || ''}>
          <option value="">All priorities</option>
          {Object.entries(priorities).map(([id, label]) => (
            <option value={id} key={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <div className="grid min-w-0 grid-cols-2 gap-2 xl:col-span-2">
        <label>
          From date
          <DateFilterInput
            name="date_from"
            defaultValue={filters.date_from}
            placeholder="Any date"
            ariaLabel="From date"
          />
        </label>
        <label>
          To date
          <DateFilterInput
            name="date_to"
            defaultValue={filters.date_to}
            placeholder="Any date"
            ariaLabel="To date"
          />
        </label>
      </div>
      {filters.view !== 'overdue' && (
        <label className="action-overdue">
          <input type="checkbox" name="overdue" value="true" defaultChecked={!!filters.overdue} />
          Overdue only
        </label>
      )}
    </>
  )
}

function Scope({ filters }: { filters: ActionFilters }) {
  return (
    <>
      {filters.view && <input type="hidden" name="view" value={filters.view} />}
      {filters.assigned_to && filters.view !== 'my_work' && (
        <input type="hidden" name="assigned_to" value={filters.assigned_to} />
      )}
    </>
  )
}

export function ActionFilterBar({ filters, questions, view, assignee, count }: FilterProps) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState(filters.q || '')
  const [pending, start] = useTransition()
  const chips = filterChips(filters, assignee)
  const key = actionHref(filters)
  useEffect(() => {
    setSearch(filters.q || '')
    setOpen(false)
  }, [key, filters.q])

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>
    const next = actionFilters(values, filters.assigned_to || '')
    setOpen(false)
    setSearch(next.q || '')
    start(() => router.push(actionHref(next), { scroll: false }))
  }

  const searchBox = (
    <div className="relative min-w-0 flex-1">
      <Search
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
        size={17}
        aria-hidden
      />
      <Input
        name="q"
        type="search"
        aria-label="Search actions"
        value={search}
        onChange={event => setSearch(event.target.value)}
        placeholder="Search"
        className="min-h-[46px] pl-10 pr-11 sm:min-h-[46px] sm:rounded-xl"
      />
      <button
        type="submit"
        aria-label="Run search"
        className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-xl"
      >
        <ArrowRight size={17} aria-hidden />
      </button>
    </div>
  )
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold text-[#1d3228]">{view}</h2>
        <span role="status" className="inline-flex shrink-0 items-center gap-1 text-sm tabular-nums text-slate-600">
          {pending ? (
            <>
              <Loader2 className="motion-safe:animate-spin" size={16} aria-hidden />
              Updating…
            </>
          ) : (
            count + (count === 1 ? ' action' : ' actions')
          )}
        </span>
      </div>
      <div className="flex items-center gap-2 xl:hidden">
        <form className="min-w-0 flex-1" action="/actions" method="get" onSubmit={submit}>
          <Scope filters={filters} />
          {chips
            .filter(c => c.key !== 'assigned_to' && c.key !== 'q')
            .map(c => (
              <input key={c.key} type="hidden" name={c.key} value={String(filters[c.key])} />
            ))}
          {searchBox}
        </form>
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="outline" className="min-h-[46px] rounded-xl px-3">
              <SlidersHorizontal size={17} aria-hidden /> Filters
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom" className="flex flex-col px-4 pt-5">
            <SheetTitle className="workspace-title pr-10">Filters</SheetTitle>
            <SheetDescription className="mb-3 mt-1">Filter within {view}.</SheetDescription>
            <form action="/actions" method="get" className="flex min-h-0 flex-col" onSubmit={submit}>
              <Scope filters={filters} />
              <input type="hidden" name="q" value={search} />
              <div className="action-refinements grid gap-3 overflow-y-auto overscroll-contain px-1 py-2">
                <Refinements filters={filters} questions={questions} />
              </div>
              <div className="grid grid-cols-2 gap-2 border-t pt-3">
                <SheetClose asChild>
                  <Button type="button" variant="outline" className="min-h-12">
                    Cancel
                  </Button>
                </SheetClose>
                <Button type="submit" className="min-h-12" disabled={pending}>
                  Apply
                </Button>
              </div>
            </form>
          </SheetContent>
        </Sheet>
      </div>
      <form
        action="/actions"
        method="get"
        key={key}
        className="action-refinements hidden grid-cols-6 items-end gap-3 xl:grid"
        onSubmit={submit}
      >
        <Scope filters={filters} />
        <div className="col-span-2">{searchBox}</div>
        <Refinements filters={filters} questions={questions} />
        <Button type="submit" className="min-h-[46px]" disabled={pending}>
          Apply filters
        </Button>
      </form>
      {!!chips.length && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1" role="group" aria-label="Active filters">
          {chips.map(chip => (
            <Link
              className="action-chip"
              key={chip.key}
              href={chip.href}
              prefetch={false}
              scroll={false}
              title={chip.label}
              aria-label={'Remove ' + chip.label + ' filter'}
            >
              <span className="truncate">{chip.label}</span>
              <X size={15} aria-hidden />
            </Link>
          ))}
          <Link
            className="inline-flex min-h-11 items-center px-2 text-sm font-semibold underline underline-offset-4"
            href={clearActionFilters(filters)}
            scroll={false}
          >
            Clear filters
          </Link>
        </div>
      )}
    </div>
  )
}
