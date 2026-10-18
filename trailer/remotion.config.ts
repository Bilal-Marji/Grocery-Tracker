// Renders with the installed Microsoft Edge (Chromium) instead of downloading a separate Chrome.
import { Config } from '@remotion/cli/config'

Config.setBrowserExecutable('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe')
Config.setVideoImageFormat('jpeg')
Config.setJpegQuality(92)
