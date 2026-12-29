"""The dashboard mounts the drawing router; no agent tools or hooks."""
from hermes_sdk import Plugin

plugin = Plugin()
plugin.skill('inline-excalidraw', 'skills/inline-excalidraw/SKILL.md',
             'Show Excalidraw with a PNG and optional in-chat editing.')
