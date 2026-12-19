import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Tabs } from 'expo-router/js-tabs';

import { AppTour } from '@/components/tour/AppTour';
import type { IconName } from '@/components/ui';
import { t } from '@/i18n';
import { colors, sizes } from '@/theme';

const TABS: { name: string; title: string; icon: IconName; iconActive: IconName }[] = [
  { name: 'index', title: t('Schrank'), icon: 'shirt-outline', iconActive: 'shirt' },
  { name: 'today', title: t('Heute'), icon: 'sparkles-outline', iconActive: 'sparkles' },
  { name: 'studio', title: t('Studio'), icon: 'body-outline', iconActive: 'body' },
  { name: 'diary', title: t('Tagebuch'), icon: 'calendar-outline', iconActive: 'calendar' },
  { name: 'profile', title: t('Profil'), icon: 'person-outline', iconActive: 'person' },
];

// Lange Beschriftungen (z. B. „Aujourd'hui“) etwas kleiner, damit sie auch auf schmalen Handys ganz passen.
const LONG_LABELS = TABS.some((tab) => tab.title.length > 9);

export default function TabsLayout() {
  // Feste Höhe plus Safe-Area unten, damit Symbol und Beschriftung überall Platz haben.
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1 }}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.text,
          tabBarInactiveTintColor: colors.textFaint,
          tabBarStyle: {
            backgroundColor: colors.bg,
            borderTopColor: colors.border,
            borderTopWidth: StyleSheet.hairlineWidth,
            elevation: 0,
            height: sizes.tabBar + insets.bottom,
            paddingTop: 2,
            paddingBottom: insets.bottom,
          },
          tabBarLabelStyle: { fontSize: LONG_LABELS ? 10 : 11, lineHeight: 14, letterSpacing: LONG_LABELS ? 0 : 0.2, fontWeight: '600' },
          sceneStyle: { backgroundColor: colors.bg },
        }}>
        {TABS.map((tab) => (
          <Tabs.Screen
            key={tab.name}
            name={tab.name}
            options={{
              title: tab.title,
              tabBarButtonTestID: `tab-${tab.name}`,
              tabBarIcon: ({ color, focused, size }) => (
                <Ionicons name={focused ? tab.iconActive : tab.icon} size={(size ?? 22) - 1} color={String(color ?? colors.text)} />
              ),
            }}
          />
        ))}
      </Tabs>
      <AppTour />
    </View>
  );
}
