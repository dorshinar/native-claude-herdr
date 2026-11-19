// The app's base components, as things that take any call: enough to load and run the
// mod's drawing code in node, where what matters is that it does not throw.
import { chain } from './chain.mjs';
import { fieldState } from './focus.mjs';

export const h_flex = chain(),
  v_flex = chain(),
  Input = chain(),
  TextView = chain(),
  InputState = fieldState,
  Popup = chain(),
  TextareaState = fieldState,
  Textarea = chain(),
  EditorState = chain(),
  ScrollHandle = chain(),
  Editor = chain(),
  v_virtual_list = chain(),
  h_virtual_list = chain();
