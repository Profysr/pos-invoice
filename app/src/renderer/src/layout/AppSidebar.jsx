import { useState } from 'react'
import { Burger, NavLink, ScrollArea } from '@mantine/core'
import { IconFileInvoice, IconHistory, IconPrinter, IconSettings } from '@tabler/icons-react'
import UpdatesControl from './UpdatesControl'

const navItems = [
  { id: 'new-invoice', label: 'New Invoice', icon: IconFileInvoice },
  { id: 'bulk-printing', label: 'Bulk Printing', icon: IconPrinter, color: 'teal' },
  { id: 'history', label: 'History', icon: IconHistory },
  { id: 'settings', label: 'Settings', icon: IconSettings }
]

function AppSidebar({
  activeView,
  onNavigate,
  collapsed = true,
  onToggle = () => {}
}) {
  const [hovered, setHovered] = useState(null)

  return (
    <aside className="app-sidebar" data-collapsed={collapsed ? 'true' : undefined}>
      <div className="app-brand">
        <Burger
          size="sm"
          opened={!collapsed}
          onClick={onToggle}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        />
      </div>

      <ScrollArea style={{ flex: '1 1 auto', minHeight: 0 }} offsetScrollbars="y">
        <nav className="app-sidebar-nav" aria-label="Main navigation">
          {navItems.map(({ id, label, icon: Icon, color }) => {
            const isActive = activeView === id
            const isHighlighted = isActive || hovered === id
            return (
              <NavLink
                key={id}
                className="app-nav-link"
                classNames={{ body: 'app-nav-body', section: 'app-nav-section' }}
                label={label}
                title={label}
                leftSection={<Icon size={18} stroke={1.6} />}
                active={isActive}
                onClick={() => {
                  setHovered(null)
                  onNavigate(id)
                }}
                onMouseEnter={() => setHovered(id)}
                onMouseLeave={() => setHovered(null)}
                style={(theme) => {
                  // Items with their own color get a dark fill so they stand apart.
                  const c = color ? theme.colors[color] : theme.colors.accent
                  const dark = Boolean(color)
                  return {
                    borderRadius: theme.radius.sm,
                    color: isActive && dark
                      ? theme.white
                      : isHighlighted
                        ? c[dark ? 8 : 6]
                        : theme.colors.dark[7],
                    background: isActive
                      ? c[dark ? 8 : 0]
                      : dark && isHighlighted
                        ? c[0]
                        : undefined,
                    fontWeight: isActive ? 600 : 400
                  }
                }}
              />
            )
          })}
        </nav>
      </ScrollArea>

      <UpdatesControl collapsed={collapsed} />
    </aside>
  )
}

export default AppSidebar
