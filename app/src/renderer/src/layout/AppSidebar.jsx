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
            return (
              <NavLink
                key={id}
                className="app-nav-link"
                classNames={{ body: 'app-nav-body', section: 'app-nav-section' }}
                label={label}
                title={label}
                leftSection={<Icon size={18} stroke={1.6} />}
                active={isActive}
                onClick={() => onNavigate(id)}
                style={(theme) =>
                  color
                    ? // One constant look for colored items: the active state, always.
                      {
                        borderRadius: theme.radius.sm,
                        background: theme.colors[color][8],
                        color: theme.white,
                        fontWeight: 600
                      }
                    : {
                        borderRadius: theme.radius.sm,
                        color: isActive ? theme.colors.accent[6] : theme.colors.dark[7],
                        background: isActive ? theme.colors.accent[0] : undefined,
                        fontWeight: isActive ? 600 : 400
                      }
                }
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
