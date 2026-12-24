# Templates and examples

Read this when you write a plan or a result.

## Plan

```markdown
# <Question in one sentence>

- Because: <what we saw>
- We think: <change> will make <which people> <do what>
- Decides: <one number>, on <platform>, in <language>
- Second look: <one or two numbers>
- Values: <a>, <b>
- Pieces: <how many for each value>, drawn by lot with seed <n>
- Groups: <how similar pieces were put together>
- We look on: <date>. Earlier only for complaints or broken posts
- If a wins we <do this>. If b wins we <do this>. If we can't tell we <do this>
```

## Result

```markdown
- Pieces: <n> with a, <n> with b
- Result: <middle value of a> against <middle value of b>, shuffled labels do this in <p> of tries
- We say: <a works better here, for now | we can't tell>
- We change: <what is different in the next batch>
- Next question: <one>
```

## A good and a bad test

| | Bad | Good |
| --- | --- | --- |
| Question | Which video is the best? | Do people stay longer when the first line is a complaint and not a greeting? |
| Values | A funny video against a serious one, in two languages | Same style, same language, first line changed |
| Who gets what | We felt that this style suits that topic | Similar videos in pairs, and the script tosses the coin |
| Decision | "b got 40 more likes" | "Middle finish rate 41% against 33%, 8 videos each, shuffled labels do this in 3% of tries" |
| No difference | We wait another week, until something wins | "We can't tell. We keep the one that is quicker to make" |

## Files

`pieces.csv` needs `id` and `group`. `results.csv` needs `id`, `group`, `value` and `score`, for one platform and one language, with one row for each piece. Scores are plain numbers with a point, such as 41.5.
