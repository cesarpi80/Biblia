import { joinCodeSchema } from '@bibleapp/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';
import { BackHeader } from '@/components/BackHeader';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { useChurchMembership } from '@/lib/church';

/** Opened by the church's QR code (bibleapp://join/CODE). Joining still needs a tap. */
export default function JoinFromLinkScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ code: string }>();
  const code = joinCodeSchema.safeParse(params.code);
  const { join, busy, error } = useChurchMembership();
  const [joined, setJoined] = useState<string | null>(null);

  return (
    <Screen>
      <BackHeader />
      <AppText variant="title">{t('church.joinLinkTitle')}</AppText>
      <Card>
        {code.success ? (
          <>
            <AppText>{t('church.joinLinkBody', { code: code.data })}</AppText>
            {joined ? (
              <>
                <AppText variant="label" accessibilityLiveRegion="polite">
                  {t('church.joined', { church: joined })}
                </AppText>
                <Button label={t('common.continue')} onPress={() => router.replace('/church')} />
              </>
            ) : (
              <Button
                label={t('church.join')}
                loading={busy}
                onPress={() => {
                  void join(code.data).then((name) => {
                    if (name !== null) setJoined(name);
                  });
                }}
              />
            )}
          </>
        ) : (
          <AppText variant="error">{t('errors.joinCodeInvalid')}</AppText>
        )}
        {error ? (
          <AppText variant="error" accessibilityRole="alert">
            {t(error.code)}
          </AppText>
        ) : null}
      </Card>
    </Screen>
  );
}
