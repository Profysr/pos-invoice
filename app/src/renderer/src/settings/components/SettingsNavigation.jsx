import { NavLink } from '@mantine/core'
import { IconPrinter, IconCloudDownload } from '@tabler/icons-react'

const items = [
  { id: 'printer', label: 'Printer', icon: IconPrinter },
  { id: 'updates', label: 'Updates', icon: IconCloudDownload }
]

function SettingsNavigation({ activeTab, onChange }) {
  return (
    <nav
      className="settings-side-nav"
      aria-label="Settings sections"
      role="tablist"
      aria-orientation="vertical"
    >
      {items.map(({ id, label, icon: Icon }) => {
        const active = activeTab === id

        return (
          <NavLink
            key={id}
            label={label}
            leftSection={<Icon size={16} stroke={1.6} />}
            active={active}
            role="tab"
            aria-selected={active}
            aria-controls={`settings-panel-${id}`}
            id={`settings-tab-${id}`}
            onClick={() => onChange(id)}
            style={(theme) => ({
              borderRadius: theme.radius.sm,
              color: active ? theme.colors.accent[6] : theme.colors.dark[7],
              background: active ? theme.colors.accent[0] : undefined,
              fontWeight: active ? 600 : 400,
              padding: '9px 10px',
              cursor: 'pointer'
            })}
          />
        )
      })}
    </nav>
  )
}

export default SettingsNavigation
