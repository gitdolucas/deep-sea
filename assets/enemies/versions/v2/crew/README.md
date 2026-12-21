# Tripulação V2 · rigs humanoides

Abra [captain.blend](captain.blend) ou [gunner.blend](gunner.blend) no Blender. Ambos abrem em modo Pose, em T, com texturas incorporadas e sem clipes. Os arquivos [captain.glb](captain.glb) e [gunner.glb](gunner.glb) contêm as malhas e os esqueletos usados na [demo V2](/stoneclaw-horde.html?crew). Use **Esqueleto** para ver as juntas e **Testar pose** para baixar os braços. Clique de novo para restaurar a pose inicial.

| Modelo | Juntas no GLB, incluindo Root | Controles extras no Blender | Objetos independentes |
| --- | ---: | ---: | --- |
| Capitão | 61 | 8 | Sabre e Lantern |
| Canhoneiro | 55 | 8 | Cannon |

## Primeira pose no Blender

1. Mova `Root` para deslocar o personagem inteiro. Mova `Hips` para baixar a bacia mantendo os pés no chão.
2. Posicione os pés com `IK_Foot.L` e `IK_Foot.R`. Os losangos `Pole_Knee` orientam os joelhos.
3. Os braços começam em FK. Gire `Clavicle`, `UpperArm`, `Forearm` e `Hand` de cada lado. A rotação longitudinal do punho distribui parte da torção pelo antebraço.
4. Para alcançar um ponto com a mão, selecione `IK_Hand.L` ou `IK_Hand.R`. Em **Bone Properties → Custom Properties**, ajuste `IK` para 1 e mova o controle. Ajuste o cotovelo com `Pole_Elbow`. A mesma propriedade nos pés permite desligar IK com 0. Troque na pose inicial ou alinhe os controles antes da troca. Não há alinhamento automático.
5. Use a coleção **Dedos** para as três falanges de cada dedo. Em **Detalhes**, o Capitão tem três cadeias de barba com dois ossos cada. As malhas originais unem partes dos dedos, roupas e adornos. Confira a silhueta em flexões grandes e ajuste os pesos conforme o gesto. Não há rig facial.

Os objetos soltos ficam sem parentesco e sem pesos. A cena usa metros e 30 quadros por segundo. Para exportar animações futuras, amostre os movimentos dos ossos de deformação no exportador glTF. Os controles IK e as restrições pertencem ao Blender.

## Reproduzir e validar

Na raiz do projeto, com Blender 5.3.1 no PATH, use os GLBs separados da [revisão anterior](https://github.com/gitdolucas/deep-sea/commit/c8fba8570bd341146e5270e9121b0b39da35eeca). O gerador usa os pontos anatômicos medidos nessa revisão. A saída em um diretório temporário preserva as animações que você criar nos arquivos editáveis.

```sh
crew=assets/enemies/versions/v2/crew
work=$(mktemp -d)
mkdir "$work/base"
for name in captain gunner; do
  git show "c8fba85:$crew/$name.glb" > "$work/base/$name.glb"
done
blender -b --factory-startup --python-exit-code 1 -P scripts/rig-crew.py -- "$work/base" "$work/export"
blender -b --factory-startup --python-exit-code 1 -P scripts/verify-crew-rig.py -- "$work/export"
```

Para testar os arquivos do repositório, passe `"$crew"` como último argumento do verificador. Ele espera os rigs iniciais sem animações.
