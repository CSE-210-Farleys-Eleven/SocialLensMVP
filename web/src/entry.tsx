import { mount } from './main';
import { loopbackAddress } from './shell/config';
import { createLiveApp } from './shell/live';

// Sign-in returns to 127.0.0.1 and saved sessions belong to that exact address, so a page opened
// as "localhost" moves there first instead of failing later, half-way through sign-in.
const moved = loopbackAddress(window.location.href);
if (moved) window.location.replace(moved);
else mount(createLiveApp());
