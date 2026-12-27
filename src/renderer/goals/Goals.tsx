import { useState } from 'react'
import { IconPlus as Plus, IconTarget as Target } from '@tabler/icons-react'
import { RangeChart } from '../overview/charts'
import { day, money, percent, type Goal } from '../format'
import { ProgressBar, Button, Card, EmptyState, CardHeader, CollapsibleSection, Metric, Table, Badge } from '../ui'
import { useStateData } from '../store'
import { GoalForm, RetirementForm } from './forms'

export function Goals() {
    const s = useStateData(),
        [edit, setEdit] = useState<Partial<Goal> | null>(null),
        [plan, setPlan] = useState(false),
        r = s.retirement,
        p = r.projection
    return (
        <div className="space-y-4">
            <Card>
                <CardHeader
                    title="Dream funds"
                    note="What you're saving for, and what it takes each month."
                    trailing={
                        <Button
                            variant="main"
                            icon={<Plus />}
                            onClick={() => setEdit({})}
                        >
                            Add a goal
                        </Button>
                    }
                />
                {s.goals.length ? (
                    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                        {s.goals.map((g) => (
                            <button
                                key={g.id}
                                type="button"
                                onClick={() => setEdit(g)}
                                className="rounded-xl bg-fill p-4 text-left transition-colors hover:bg-line"
                            >
                                <div className="mb-3 flex items-center justify-between gap-2">
                                    <span className="truncate font-medium">{g.name}</span>
                                    <Badge color={g.on_track ? 'good' : 'warn'}>{g.on_track ? 'On track' : 'Behind'}</Badge>
                                </div>
                                <div className="num mb-2 text-lg font-semibold tracking-[-0.02em]">
                                    {money(g.saved_now)}
                                    <span className="text-[13px] font-normal text-soft"> of {money(g.target)}</span>
                                </div>
                                <ProgressBar
                                    part={g.saved_now / g.target}
                                    color="retirement"
                                />
                                <p className="mt-3 text-xs text-soft">
                                    {g.on_track
                                        ? `By ${day(g.target_date)}`
                                        : g.months_left
                                          ? `Needs ${money(g.monthly_needed)} a month by ${day(g.target_date)}. You put in ${money(g.monthly)}.`
                                          : `The date has passed, ${money(g.gap_at_date)} short.`}
                                </p>
                            </button>
                        ))}
                    </div>
                ) : (
                    <EmptyState
                        icon={<Target />}
                        title="No goals yet"
                    >
                        Add a trip, a house or anything else you're saving for.
                    </EmptyState>
                )}
            </Card>
            <Card>
                <CardHeader
                    title="Retirement"
                    note={
                        p
                            ? r.monthly_now >= r.monthly_needed
                                ? "At average growth, you're saving enough."
                                : `At average growth you'd need ${money(r.monthly_needed)} a month. You put in ${money(r.monthly_now)}.`
                            : undefined
                    }
                    trailing={
                        <Button onClick={() => setPlan(true)}>{p ? 'Change the plan' : 'Set it up'}</Button>
                    }
                />
                {p ? (
                    <>
                        <div className="mb-6 grid grid-cols-2 gap-5 md:grid-cols-4">
                            <Metric
                                label="Saved today"
                                value={money(r.counted_savings)}
                            />
                            <Metric
                                label={`Needed at ${r.retire_at}`}
                                value={money(r.savings_needed)}
                            />
                            <Metric
                                label={`Middle outcome at ${r.retire_at}`}
                                value={money(p.middle)}
                            />
                            {p.target && (
                                <Metric
                                    label="Chance of reaching it"
                                    value={percent(p.chance_of_reaching_target_pct, 0)}
                                />
                            )}
                        </div>
                        <RangeChart
                            rows={p.by_year}
                            target={p.target}
                            startAge={r.age_now}
                        />
                        <p className="mt-3 text-xs text-soft">
                            The line is the middle outcome. The shaded area runs from bad markets (1 in 10) to good ones (1 in
                            10). In today's dollars, before tax, with {p.assumptions.return_pct}% growth and{' '}
                            {p.assumptions.inflation_pct}% inflation a year. This is an estimate.
                        </p>
                        <div className="mt-2">
                            <CollapsibleSection label="Show the numbers">
                                <Table
                                    heads={['Age', 'Bad markets', 'Middle', 'Good markets']}
                                    rows={p.by_year
                                        .filter(
                                            (y: { year: number }, i: number, all: unknown[]) =>
                                                y.year % 5 === 0 || i === all.length - 1,
                                        )
                                        .map((y: {
                                            year: number;
                                            bad: number;
                                            middle: number;
                                            good: number
                                        }) => [
                                            r.age_now + y.year,
                                            money(y.bad),
                                            money(y.middle),
                                            money(y.good),
                                        ])}
                                />
                            </CollapsibleSection>
                        </div>
                    </>
                ) : (
                    <p className="text-[13px] text-soft">
                        Add your birth year and the income you want, and see where your savings are heading.
                    </p>
                )}
            </Card>
            <GoalForm
                g={edit}
                close={() => setEdit(null)}
            />
            <RetirementForm
                open={plan}
                close={() => setPlan(false)}
            />
        </div>
    )
}
