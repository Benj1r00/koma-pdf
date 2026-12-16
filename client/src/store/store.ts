import { configureStore } from "@reduxjs/toolkit";
import appReducer from "./slices/appSlice";
import mangaReducer from "./slices/mangaSlice";

export const store = configureStore({
  reducer: {
    app: appReducer,
    manga: mangaReducer,
  },
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
