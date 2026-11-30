(function () {
  function createSession(options) {
    options = options || {};
    var mode = options.mode;
    var participants = options.participants;

    if (mode !== 'duelo' && mode !== 'equipes') {
      throw new Error('Modo deve ser duelo ou equipes');
    }
    if (!Array.isArray(participants)) {
      throw new Error('Participantes devem ser um array');
    }
    if (mode === 'duelo' && participants.length !== 2) {
      throw new Error('Duelo exige exatamente 2 participantes');
    }
    if (mode === 'equipes' && (participants.length < 2 || participants.length > 6)) {
      throw new Error('Equipes exige de 2 a 6 participantes');
    }

    var requireSignal = options.requireSignal === undefined
      ? mode === 'equipes'
      : Boolean(options.requireSignal);
    var participantState = participants.map(function (participant) {
      return {
        id: participant.id,
        name: participant.name,
        shape: participant.shape,
        color: participant.color,
        score: 0
      };
    });
    var activeIndex = 0;
    var hasSignaled = false;
    var consumedSignals = 0;
    var hintsUsed = 0;

    function getState() {
      return {
        participants: participantState.map(function (participant) {
          return {
            id: participant.id,
            name: participant.name,
            shape: participant.shape,
            color: participant.color,
            score: participant.score
          };
        }),
        activeIndex: activeIndex,
        mode: mode,
        requireSignal: requireSignal,
        hasSignaled: hasSignaled,
        hintsUsed: hintsUsed,
        hintsRemaining: 3 - hintsUsed
      };
    }

    return {
      getState: getState,
      canFlip: function () {
        return !requireSignal || hasSignaled;
      },
      confirmSignal: function () {
        hasSignaled = true;
        return true;
      },
      consumeSignal: function () {
        if (!hasSignaled) {
          return false;
        }
        hasSignaled = false;
        consumedSignals += 1;
        return true;
      },
      resolvePair: function (matched) {
        if (requireSignal && consumedSignals < 2) {
          return false;
        }
        if (matched) {
          participantState[activeIndex].score += 1;
        } else {
          activeIndex = (activeIndex + 1) % participantState.length;
        }
        consumedSignals = 0;
        return true;
      },
      consumeHint: function () {
        if (hintsUsed >= 3) {
          return false;
        }
        hintsUsed += 1;
        return true;
      },
      getResult: function () {
        var scores = {};
        var highest = -Infinity;
        participantState.forEach(function (participant) {
          scores[participant.id] = participant.score;
          if (participant.score > highest) {
            highest = participant.score;
          }
        });
        return {
          scores: scores,
          winnerIds: participantState
            .filter(function (participant) { return participant.score === highest; })
            .map(function (participant) { return participant.id; }),
          isTie: participantState.filter(function (participant) {
            return participant.score === highest;
          }).length > 1
        };
      }
    };
  }

  window.DVC_MODES = { createSession: createSession };
}());
