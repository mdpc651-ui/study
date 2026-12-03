import React from 'react';

export type DashboardTab = 'home' | 'refer' | 'gift' | 'withdraw';

interface BottomNavProps {
  activeTab: DashboardTab;
  onSelectTab: (tab: DashboardTab) => void;
}

const HomeNavIcon: React.FC<{ active: boolean }> = ({ active }) => (
  <svg
    viewBox="0 0 24 24"
    className={`w-7 h-7 transition-transform duration-150 ${active ? 'scale-105' : ''}`}
    fill="none"
    aria-hidden="true"
  >
    <path
      d="M11.3 3.3C11.7 2.95 12.3 2.95 12.7 3.3L20.7 10.3C21.15 10.7 20.87 11.45 20.27 11.45H19V19.5C19 20.33 18.33 21 17.5 21H6.5C5.67 21 5 20.33 5 19.5V11.45H3.73C3.13 11.45 2.85 10.7 3.3 10.3L11.3 3.3Z"
      fill={active ? '#F4C427' : '#111318'}
    />
    <rect x="10.25" y="13.25" width="3.5" height="3.5" rx="0.5" fill="#FFFFFF" />
  </svg>
);

const ReferNavIcon: React.FC<{ active: boolean }> = ({ active }) => {
  const fill = active ? '#F4C427' : '#111318';
  return (
    <svg
      viewBox="0 0 24 24"
      className={`w-7 h-7 transition-transform duration-150 ${active ? 'scale-105' : ''}`}
      fill="none"
      aria-hidden="true"
    >
      {/* Back left person */}
      <circle cx="6.2" cy="8.2" r="2.2" fill={fill} />
      <path
        d="M2.2 15.2C2.2 13.1 3.9 11.6 6.2 11.6C7.1 11.6 7.9 11.85 8.55 12.25C7.6 13.05 7 14.2 6.85 15.6H2.7C2.4 15.6 2.2 15.42 2.2 15.2Z"
        fill={fill}
      />
      {/* Back right person */}
      <circle cx="17.8" cy="8.2" r="2.2" fill={fill} />
      <path
        d="M21.8 15.2C21.8 15.42 21.6 15.6 21.3 15.6H17.15C17 14.2 16.4 13.05 15.45 12.25C16.1 11.85 16.9 11.6 17.8 11.6C20.1 11.6 21.8 13.1 21.8 15.2Z"
        fill={fill}
      />
      {/* Front center person */}
      <circle cx="12" cy="10.5" r="2.8" fill={fill} />
      <path
        d="M6.8 19.2C6.8 16.45 9.1 14.5 12 14.5C14.9 14.5 17.2 16.45 17.2 19.2C17.2 19.65 16.85 20 16.4 20H7.6C7.15 20 6.8 19.65 6.8 19.2Z"
        fill={fill}
      />
    </svg>
  );
};

const GiftNavIcon: React.FC<{ active: boolean }> = ({ active }) => {
  const fill = active ? '#F4C427' : '#111318';
  return (
    <svg
      viewBox="0 0 24 24"
      className={`w-7 h-7 transition-transform duration-150 ${active ? 'scale-105' : ''}`}
      fill="none"
      aria-hidden="true"
    >
      {/* Ribbon bow */}
      <path
        d="M12 7.5C10.2 7.5 7.4 6.7 7.4 4.9C7.4 3.7 8.4 3 9.5 3C10.9 3 11.7 4.7 12 6.4C12.3 4.7 13.1 3 14.5 3C15.6 3 16.6 3.7 16.6 4.9C16.6 6.7 13.8 7.5 12 7.5Z"
        stroke={fill}
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      {/* Box lid */}
      <rect x="4" y="7.8" width="16" height="3.6" rx="1" fill={fill} />
      {/* Box body split by center ribbon */}
      <path
        d="M5.2 12.6H11.1V20.5H6.6C5.83 20.5 5.2 19.87 5.2 19.1V12.6Z"
        fill={fill}
      />
      <path
        d="M12.9 12.6H18.8V19.1C18.8 19.87 18.17 20.5 17.4 20.5H12.9V12.6Z"
        fill={fill}
      />
    </svg>
  );
};

const WithdrawNavIcon: React.FC<{ active: boolean }> = ({ active }) => {
  const fill = active ? '#F4C427' : '#111318';
  return (
    <svg
      viewBox="0 0 24 24"
      className={`w-7 h-7 transition-transform duration-150 ${active ? 'scale-105' : ''}`}
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M5.5 5.2H17.8C18.35 5.2 18.8 5.65 18.8 6.2V7.1H6.2C5.4 7.1 4.7 7.6 4.4 8.3V6.3C4.4 5.69 4.89 5.2 5.5 5.2Z"
        fill={fill}
      />
      <rect x="4" y="8.4" width="16" height="11.2" rx="2.6" fill={fill} />
      <circle cx="16.2" cy="14" r="1.15" fill="#FFFFFF" />
    </svg>
  );
};

export const BottomNav: React.FC<BottomNavProps> = ({ activeTab, onSelectTab }) => {
  const items: { id: DashboardTab; label: string }[] = [
    { id: 'home', label: 'Home' },
    { id: 'refer', label: 'Refer' },
    { id: 'gift', label: 'Gift' },
    { id: 'withdraw', label: 'Withdraw' },
  ];

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E6E9F2] shadow-[0_-6px_22px_rgba(16,24,40,0.06)]"
    >
      <div className="max-w-5xl mx-auto grid grid-cols-4 h-[74px] px-2">
        {items.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={active ? 'page' : undefined}
              className="relative flex flex-col items-center justify-center gap-1.5 min-h-[48px] rounded-xl cursor-pointer hover:bg-[#FAFBFD] active:scale-95 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#F4C427]"
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 w-9 h-[3px] rounded-b-full bg-[#F4C427]"
                />
              )}
              {item.id === 'home' && <HomeNavIcon active={active} />}
              {item.id === 'refer' && <ReferNavIcon active={active} />}
              {item.id === 'gift' && <GiftNavIcon active={active} />}
              {item.id === 'withdraw' && <WithdrawNavIcon active={active} />}
              <span
                className={`text-[13px] leading-none whitespace-nowrap shrink-0 transition-colors ${
                  active ? 'font-bold text-[#EAB91F]' : 'font-semibold text-[#2A2F3D]'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
