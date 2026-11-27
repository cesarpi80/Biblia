import { colors, sizes, spacing } from '@bibleapp/ui-tokens';
import { Square, SquareCheck } from 'lucide-react-native';
import { Pressable, StyleSheet } from 'react-native';
import { AppText } from './AppText';

interface CheckboxProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function Checkbox({ label, checked, onChange }: CheckboxProps) {
  const Icon = checked ? SquareCheck : Square;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      onPress={() => onChange(!checked)}
      style={styles.row}
    >
      <Icon color={checked ? colors.community.main : colors.textSecondary} size={24} />
      <AppText style={styles.label}>{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
    minHeight: sizes.minTouchTarget,
  },
  label: { flex: 1 },
});
