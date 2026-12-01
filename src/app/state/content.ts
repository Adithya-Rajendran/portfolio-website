// The content of the site as a context for the components of the page layer.
import { createContext, useContext } from 'solid-js';
import type { Content } from '../../engine/types.ts';

export const ContentContext = createContext<Content>();

export const useContent = (): Content => useContext(ContentContext);
