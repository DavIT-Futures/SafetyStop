import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';

import { colors } from '@/theme';

import { tr } from '@/i18n';

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.text,
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: colors.background },
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: tr('Start'),
          headerTitle: 'SafetyStop',
          tabBarIcon: ({ color, size }) => <Ionicons name="speedometer-outline" color={color as string} size={size} />,
        }}
      />
      <Tabs.Screen
        name="logbook"
        options={{ title: tr('Logbook'), tabBarIcon: ({ color, size }) => <Ionicons name="book-outline" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="sync"
        options={{ title: tr('Zgraj'), tabBarIcon: ({ color, size }) => <Ionicons name="bluetooth" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="sites"
        options={{ title: tr('Miejsca'), tabBarIcon: ({ color, size }) => <Ionicons name="location-outline" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="more"
        options={{ title: tr('Więcej'), tabBarIcon: ({ color, size }) => <Ionicons name="ellipsis-horizontal" color={color as string} size={size} /> }}
      />
    </Tabs>
  );
}
