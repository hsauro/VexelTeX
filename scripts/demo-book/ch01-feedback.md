---
chapter: 1
title: Keeping a Room Warm
---

A room stays warm because something *measures* its temperature. This chapter
shows what that has to do with control.

@section The thermostat

@frame fb-start
A heater warms a room, and the room loses heat to the outside. If $T$ is the
temperature of the room and $T_o$ that of the air outside, then

$$\frac{dT}{dt} = q - k\,(T - T_o)$$

A **thermostat** switches the heater off when the room is warm enough. It
compares $T$ with the value we want and *acts* on the difference.

Which of these also uses feedback?

@choice A toaster that stops after two minutes -> fb-r-timer
@choice An oven that holds 180 degrees -> fb-loop

@frame fb-r-timer remedial
The toaster never looks at the bread. It stops when its time is up, whether the
toast is pale or burnt, so nothing it does depends on the result.

@goto fb-loop

@frame fb-loop
The answer is the oven. It measures its own temperature and corrects it. The
loop is closed, and the error is $e = T_r - T \leq 1$ degree.

@goto fb-gain

@frame fb-gain
With a heater that gives $q = K\,(T_r - T)$, the room settles at

$$T_{ss} = \frac{K\,T_r + k\,T_o}{K + k}$$

The larger the gain $K$, the closer $T_{ss}$ comes to $T_r$.
