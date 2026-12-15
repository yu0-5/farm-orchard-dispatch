export const toolRules = {
  reserve: {
    title: '额外车位',
    description: '本局增加 1 个候车位。每局可用一次。',
    plan(state) {
      if (state.bonusUsed || state.result !== 'playing') return null;
      return { slotBonus: 1 };
    }
  },
  uncover: {
    title: '翻出同色果',
    description: '选一辆车，将外圈同色果换到临路位置，最多补足该车剩余装载量。',
    plan(state,car,available) {
      if (state.swapUsed || state.result !== 'playing' ||
          !['parked','waiting'].includes(car?.status)) return null;
      const visible = state.board.filter(column => available(column[0]) && column[0].color===car.color).length;
      const needed = car.capacity - car.load - visible;
      if (needed <= 0) return null;
      const placements = state.board.flatMap((column,sector) => {
        const front=column[0];
        if (!available(front) || front.color===car.color) return [];
        const depth=column.findIndex(fruit=>fruit.card===front.card && fruit.color===car.color);
        return depth > 0 ? [{sector,depth}] : [];
      }).sort((a,b)=>a.depth-b.depth || a.sector-b.sector);
      return placements.length ? { swaps:placements.slice(0,needed) } : null;
    }
  }
};
