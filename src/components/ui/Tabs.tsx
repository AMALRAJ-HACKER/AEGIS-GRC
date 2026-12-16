import { TabIndicator, type TabItem } from '@/components/motion/TabIndicator';

export function Tabs<T extends string>({
  tabs,
  active,
  onChange,
  variant = 'underline',
  className = '',
}: {
  tabs: TabItem<T>[];
  active: T;
  onChange: (id: T) => void;
  variant?: 'underline' | 'pill';
  className?: string;
}) {
  return (
    <TabIndicator
      tabs={tabs}
      active={active}
      onChange={onChange}
      variant={variant}
      className={className}
    />
  );
}
