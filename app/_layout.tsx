import { Stack } from 'expo-router';
import { Provider } from '../src/context';
import { colors } from '../src/design';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Toaster } from 'sonner-native';
import { ConfirmationProvider } from '../src/bottom-sheet';
import { WorkOrderAlerts } from '../src/work-order-alerts-native';
export default function Layout() { return <GestureHandlerRootView style={{flex:1}}><Provider><ConfirmationProvider><Stack screenOptions={{headerStyle:{backgroundColor:colors.navy},headerTintColor:colors.surface,contentStyle:{backgroundColor:colors.background},title:'VidriAlumControl'}}><Stack.Screen name="index" options={{headerShown:false}} /></Stack><WorkOrderAlerts /><Toaster /></ConfirmationProvider></Provider></GestureHandlerRootView>; }
