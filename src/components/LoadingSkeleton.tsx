import type { ReactNode } from 'react'

export type LoadingSkeletonLayout = 'list' | 'feed' | 'detail' | 'form' | 'profile' | 'calendar' | 'compact'

interface LoadingSkeletonProps {
  label: string
  layout?: LoadingSkeletonLayout
  className?: string
}

function Shape({ className }: { className: string }) {
  return <span className={`app-skeleton ${className}`} />
}

function Lines({ count = 2 }: { count?: number }) {
  return (
    <span className="app-loading__lines">
      {Array.from({ length: count }, (_, index) => (
        <Shape
          key={index}
          className={`app-skeleton--line${index === count - 1 ? ' app-skeleton--line-short' : ''}`}
        />
      ))}
    </span>
  )
}

function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`app-loading__card ${className}`.trim()}>{children}</div>
}

function LoadingContent({ layout }: { layout: LoadingSkeletonLayout }) {
  if (layout === 'compact') {
    return (
      <Card>
        <Lines />
      </Card>
    )
  }

  if (layout === 'list') {
    return (
      <>
        {[0, 1, 2].map((item) => (
          <Card key={item}>
            <Shape className="app-skeleton--avatar" />
            <Lines />
          </Card>
        ))}
      </>
    )
  }

  if (layout === 'feed') {
    return (
      <>
        {[0, 1, 2].map((item) => (
          <Card key={item} className="app-loading__feed-card">
            <span className="app-loading__feed-head">
              <Shape className="app-skeleton--avatar" />
              <Lines />
            </span>
            <Lines count={3} />
          </Card>
        ))}
      </>
    )
  }

  if (layout === 'form') {
    return (
      <Card>
        <span className="app-loading__form">
          {[0, 1, 2].map((item) => (
            <span key={item} className="app-loading__field">
              <Shape className="app-skeleton--label" />
              <Shape className="app-skeleton--input" />
            </span>
          ))}
          <Shape className="app-skeleton--button" />
        </span>
      </Card>
    )
  }

  if (layout === 'profile') {
    return (
      <>
        <Card>
          <Lines />
        </Card>
        <Card>
          <span className="app-loading__form">
            <Shape className="app-skeleton--label" />
            <Shape className="app-skeleton--input" />
            <Shape className="app-skeleton--button" />
          </span>
        </Card>
      </>
    )
  }

  if (layout === 'calendar') {
    return (
      <Card>
        <span className="app-loading__calendar">
          {[0, 1, 2, 3, 4].map((item) => (
            <span key={item} className="app-loading__calendar-row">
              <Shape className="app-skeleton--label" />
              <Shape className="app-skeleton--slot" />
              <Shape className="app-skeleton--slot" />
              <Shape className="app-skeleton--slot" />
            </span>
          ))}
        </span>
      </Card>
    )
  }

  return (
    <>
      <Shape className="app-skeleton--title" />
      <Shape className="app-skeleton--line" />
      <Card>
        <Lines count={3} />
      </Card>
      <Card>
        <Lines />
      </Card>
    </>
  )
}

export function LoadingSkeleton({ label, layout = 'detail', className = '' }: LoadingSkeletonProps) {
  return (
    <div role="status" aria-label={label} aria-busy="true" className={`app-loading ${className}`.trim()}>
      <div aria-hidden="true" className={`app-loading__content app-loading__content--${layout}`}>
        <LoadingContent layout={layout} />
      </div>
    </div>
  )
}
