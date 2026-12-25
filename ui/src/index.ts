import { defineModule } from '@prusa/connect-ui/slots';
import TasksCard from './components/TasksCard.svelte';
import TasksCardEditor from './components/TasksCardEditor.svelte';
import TasksPage from './pages/TasksPage.svelte';
import { setModuleHost } from './lib/hostContext';
import './lib/motion.svelte';

export default defineModule((host) => {
  setModuleHost(host);
  host.register.page('tasks', TasksPage);
  host.register.card('tasks', TasksCard, {
    editor: TasksCardEditor
  });
});
