import { colors, radii, sizes, spacing } from '@bibleapp/ui-tokens';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useDateFormat } from '@/lib/church';
import { interFonts } from '@/lib/theme';
import { AppText } from '../AppText';

/** Local calendar day key, e.g. 2026-11-30. */
export const dayKey = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate(),
  ).padStart(2, '0')}`;

/**
 * Month grid starting on Monday. Days with events get a dot; tapping a day
 * selects it (tapping it again clears the selection).
 */
export function MonthCalendar({
  month,
  eventDays,
  selected,
  onSelect,
  onChangeMonth,
}: {
  /** Any date inside the month shown. */
  month: Date;
  eventDays: Set<string>;
  selected: string | null;
  onSelect: (day: string | null) => void;
  onChangeMonth: (delta: number) => void;
}) {
  const { t } = useTranslation();
  const format = useDateFormat();
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const leading = (first.getDay() + 6) % 7;
  const today = dayKey(new Date());
  const cells: (Date | null)[] = [
    ...Array.from({ length: leading }, () => null),
    ...Array.from(
      { length: daysInMonth },
      (_, index) => new Date(month.getFullYear(), month.getMonth(), index + 1),
    ),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  // 2024-01-01 was a Monday: use it to print the weekday initials in the app language.
  const weekdays = Array.from({ length: 7 }, (_, index) =>
    format.weekday(new Date(2024, 0, 1 + index)),
  );

  return (
    <View style={styles.calendar}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('church.prevMonth')}
          onPress={() => onChangeMonth(-1)}
          style={styles.navButton}
        >
          <ChevronLeft color={colors.textPrimary} size={22} />
        </Pressable>
        <AppText variant="label" style={styles.monthTitle}>
          {format.month(first)}
        </AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('church.nextMonth')}
          onPress={() => onChangeMonth(1)}
          style={styles.navButton}
        >
          <ChevronRight color={colors.textPrimary} size={22} />
        </Pressable>
      </View>
      <View style={styles.week}>
        {weekdays.map((label, index) => (
          <AppText key={index} variant="secondary" style={styles.weekday}>
            {label}
          </AppText>
        ))}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, row) => (
        <View key={row} style={styles.week}>
          {cells.slice(row * 7, row * 7 + 7).map((date, index) => {
            if (!date) return <View key={index} style={styles.cell} />;
            const key = dayKey(date);
            const isSelected = key === selected;
            const hasEvents = eventDays.has(key);
            return (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={format.longDate(date)}
                onPress={() => onSelect(isSelected ? null : key)}
                style={[styles.cell, isSelected && styles.selected]}
              >
                <AppText style={[key === today && styles.today, isSelected && styles.selectedText]}>
                  {date.getDate()}
                </AppText>
                <View
                  style={[
                    styles.dot,
                    hasEvents && {
                      backgroundColor: isSelected ? colors.onAccent : colors.community.main,
                    },
                  ]}
                />
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  calendar: {
    padding: spacing(3),
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.card,
    backgroundColor: colors.surface,
    gap: spacing(1),
  },
  header: { flexDirection: 'row', alignItems: 'center' },
  monthTitle: { flex: 1, textAlign: 'center', textTransform: 'capitalize' },
  navButton: {
    width: sizes.minTouchTarget,
    height: sizes.minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', textTransform: 'uppercase' },
  cell: {
    flex: 1,
    minHeight: sizes.minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.input,
  },
  selected: { backgroundColor: colors.community.main },
  selectedText: { color: colors.onAccent },
  today: { fontFamily: interFonts.bold, color: colors.community.dark },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 2 },
});
