import { churchSearchResponseSchema, type PublicChurch } from '@bibleapp/shared';
import { router } from 'expo-router';
import { Church } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';
import { BackHeader } from '@/components/BackHeader';
import { Button } from '@/components/Button';
import { ListRow } from '@/components/church/ListRow';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import type { ClientError } from '@/lib/api';
import { useAuth } from '@/lib/auth';

/** Find an approved church by name or city, then ask it to get in touch. */
export default function ChurchSearchScreen() {
  const { t } = useTranslation();
  const { api } = useAuth();
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [results, setResults] = useState<PublicChurch[] | null>(null);
  const [error, setError] = useState<ClientError | null>(null);
  const [busy, setBusy] = useState(false);

  async function search() {
    setBusy(true);
    const params = new URLSearchParams();
    if (name.trim()) params.set('q', name.trim());
    if (city.trim()) params.set('city', city.trim());
    const result = await api(`/churches/search?${params.toString()}`, {
      schema: churchSearchResponseSchema,
    });
    setBusy(false);
    if (result.ok) {
      setResults(result.data.churches);
      setError(null);
    } else {
      setError(result.error);
    }
  }

  return (
    <Screen>
      <BackHeader />
      <AppText variant="title">{t('church.searchTitle')}</AppText>
      <TextField
        label={t('church.searchCity')}
        value={city}
        onChangeText={setCity}
        autoComplete="postal-address-locality"
        returnKeyType="search"
        onSubmitEditing={() => void search()}
      />
      <TextField
        label={t('church.searchName')}
        value={name}
        onChangeText={setName}
        returnKeyType="search"
        onSubmitEditing={() => void search()}
      />
      <Button label={t('church.search')} loading={busy} onPress={() => void search()} />
      {error ? (
        <AppText variant="error" accessibilityRole="alert">
          {t(error.code)}
        </AppText>
      ) : null}
      {results?.length === 0 ? (
        <AppText variant="secondary">{t('church.noResults')}</AppText>
      ) : null}
      <View style={{ gap: 12 }}>
        {results?.map((church) => (
          <ListRow
            key={church.id}
            icon={Church}
            label={church.name}
            hint={`${church.city}, ${church.country} · ${t(`languageModes.${church.languageMode}`)}`}
            onPress={() =>
              router.push({
                pathname: '/church/contact',
                params: { id: church.id, name: church.name },
              })
            }
          />
        ))}
      </View>
    </Screen>
  );
}
