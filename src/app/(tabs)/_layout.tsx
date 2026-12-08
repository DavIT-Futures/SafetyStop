import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';

import { colors } from '@/theme';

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
          title: 'Start',
          headerTitle: 'SafetyStop',
          tabBarIcon: ({ color, size }) => <Ionicons name="speedometer-outline" color={color as string} size={size} />,
        }}
      />
      <Tabs.Screen
        name="logbook"
        options={{ title: 'Logbook', tabBarIcon: ({ color, size }) => <Ionicons name="book-outline" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="sync"
        options={{ title: 'Zgraj', tabBarIcon: ({ color, size }) => <Ionicons name="bluetooth" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="sites"
        options={{ title: 'Miejsca', tabBarIcon: ({ color, size }) => <Ionicons name="location-outline" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="more"
        options={{ title: 'Więcej', tabBarIcon: ({ color, size }) => <Ionicons name="ellipsis-horizontal" color={color as string} size={size} /> }}
      />
    </Tabs>
  );
}
