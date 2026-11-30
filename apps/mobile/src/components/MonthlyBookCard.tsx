import { colors, spacing } from '@bibleapp/ui-tokens';
import { router } from 'expo-router';
import { BookMarked } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { canOpenChapter, localDay, type MonthlyBookData } from '@/lib/monthly-book';
import { AppText } from './AppText';
import { Button } from './Button';
import { Card } from './Card';

/** Today screen: the book of the month and today's chapters. */
export function MonthlyBookCard({ book }: { book: MonthlyBookData }) {
  const { t } = useTranslation();
  const bookName = t(`books.${book.bookCode}`);
  const chapters = book.days.find((day) => day.date === localDay())?.chapters ?? [];
  const first = chapters.find((chapter) => canOpenChapter(book, chapter));

  return (
    <Card>
      <View style={styles.header}>
        <BookMarked color={colors.community.main} size={20} />
        <AppText variant="label">{t('monthlyBook.title')}</AppText>
      </View>
      <AppText variant="heading">{bookName}</AppText>
      <AppText variant="secondary">
        {chapters.length > 0
          ? `${t('monthlyBook.todayReading')}: ${chapters
              .map((chapter) => t('monthlyBook.reference', { book: bookName, chapter }))
              .join(', ')}`
          : t('monthlyBook.restDay')}
      </AppText>
      {first !== undefined ? (
        <Button
          label={t('monthlyBook.reference', { book: bookName, chapter: first })}
          onPress={() =>
            router.push({ pathname: '/monthly-book/[chapter]', params: { chapter: String(first) } })
          }
        />
      ) : null}
      <Button
        label={t('monthlyBook.readingPlan')}
        variant="secondary"
        onPress={() => router.push('/monthly-book')}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing(2) },
});
