import { colors, fontSizes } from '@bibleapp/ui-tokens';
import { Tabs } from 'expo-router';
import { BookOpen, Church, Sun, User } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { interFonts, useLayoutSize } from '@/lib/theme';

/** Bottom tabs on phones; a side rail on tablets (width >= 600). */
export default function TabsLayout() {
  const { t } = useTranslation();
  const isTablet = useLayoutSize() !== 'phone';

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarPosition: isTablet ? 'left' : 'bottom',
        tabBarVariant: isTablet ? 'material' : 'uikit',
        tabBarActiveTintColor: colors.community.main,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarStyle: { backgroundColor: colors.surface, borderColor: colors.border },
        tabBarLabelStyle: { fontFamily: interFonts.semibold, fontSize: fontSizes.xs },
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('nav.today'),
          tabBarIcon: ({ color, size }) => <Sun color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="studies"
        options={{
          title: t('nav.studies'),
          tabBarIcon: ({ color, size }) => <BookOpen color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="church"
        options={{
          title: t('nav.church'),
          tabBarIcon: ({ color, size }) => <Church color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t('nav.profile'),
          tabBarIcon: ({ color, size }) => <User color={color} size={size} />,
        }}
      />
    </Tabs>
  );
}
