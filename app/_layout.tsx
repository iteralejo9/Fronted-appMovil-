import { Stack } from 'expo-router';
import { Provider } from '../src/context';
import { colors } from '../src/design';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Toaster } from 'sonner-native';
export default function Layout() { return <GestureHandlerRootView style={{flex:1}}><Provider><Stack screenOptions={{headerStyle:{backgroundColor:colors.navy},headerTintColor:colors.surface,contentStyle:{backgroundColor:colors.background},title:'VidriAlumControl'}} /><Toaster /></Provider></GestureHandlerRootView>; }
