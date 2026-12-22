import '../../styles/base.css';
import '../../styles/components.css';
import '../../styles/setup.css';
import '../../styles/quiz.css';
import '../../styles/remote.css';
import { RemoteApp } from './app';

const root = document.getElementById('app');
if (root) new RemoteApp(root);
