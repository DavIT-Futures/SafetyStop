import { Ionicons } from '@expo/vector-icons';
import { router, Tabs } from 'expo-router';
import { Pressable, View } from 'react-native';

import { HeaderHelp } from '@/components/HelpIcon';
import { BrandTitle } from '@/components/brand/BrandTitle';
import { colors } from '@/theme';

import { tr } from '@/i18n';

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.text,
        headerShadowVisible: false,
        headerTitleAlign: 'left',
        headerTitle: (props) => <BrandTitle title={props.children} />,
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
          headerTitle: () => <BrandTitle />,
          headerRight: () => <HeaderHelp topic="start" tab />,
          tabBarIcon: ({ color, size }) => <Ionicons name="speedometer-outline" color={color as string} size={size} />,
        }}
      />
      <Tabs.Screen
        name="logbook"
        options={{
          title: tr('Logbook'),
          tabBarIcon: ({ color, size }) => <Ionicons name="book-outline" color={color as string} size={size} />,
          headerRight: () => (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Pressable onPress={() => router.push('/logbook-pdf')} hitSlop={12} style={{ marginRight: 18 }} accessibilityLabel={tr('Logbook w PDF')}>
                <Ionicons name="document-text-outline" size={23} color={colors.accent} />
              </Pressable>
              <HeaderHelp topic="logbook" tab />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="sync"
        options={{ title: tr('Zgraj'), headerRight: () => <HeaderHelp topic="sync" tab />, tabBarIcon: ({ color, size }) => <Ionicons name="bluetooth" color={color as string} size={size} /> }}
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
