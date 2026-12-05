import { Stack } from 'expo-router';
import { Provider } from '../src/context';
import { colors } from '../src/design';
export default function Layout() { return <Provider><Stack screenOptions={{headerStyle:{backgroundColor:colors.navy},headerTintColor:colors.surface,contentStyle:{backgroundColor:colors.background},title:'VidriAlumControl'}} /></Provider>; }
