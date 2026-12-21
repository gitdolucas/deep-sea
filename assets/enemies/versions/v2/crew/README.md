# Tripulação V2 · rigs humanoides

Na [demo V2](/stoneclaw-horde.html?crew), **Idle** reproduz os dois ciclos. Use **Pausar** e **Reiniciar** para inspecionar um quadro. **T-pose** e **Testar pose** devolvem os objetos ao chão. **Esqueleto** sobrepõe as juntas em qualquer modo.

Abra [captain.blend](captain.blend) ou [gunner.blend](gunner.blend) no Blender em modo Pose. Pressione espaço para reproduzir o ciclo. Cada GLB contém um clipe `Idle` com os movimentos do rig e dos objetos rígidos.

| Modelo | Ciclo a 30 fps | Juntas no GLB com Root | Controles extras no Blender | Objetos independentes |
| --- | --- | ---: | ---: | --- |
| [Capitão](captain.glb) | 8 s, quadros 0–239 | 61 | 8 | Sabre na direita e lampião na esquerda |
| [Canhoneiro](gunner.glb) | 6 s, quadros 0–179 | 55 | 8 | Canhão apoiado nas duas mãos |

O Capitão acompanha o entorno com a cabeça. A barba e o lampião oscilam com atraso. O Canhoneiro flexiona os joelhos e ergue o canhão na segunda expiração. Os objetos mantêm ações próprias no Blender, sem pesos ou parentesco com os ossos. Ao editar uma pegada, ajuste também as chaves do objeto e dos controles das mãos.

## Ajustar a pose no Blender

1. Mova `Root` para deslocar o personagem inteiro. Mova `Hips` para baixar a bacia mantendo os pés no chão.
2. Posicione os pés com `IK_Foot.L` e `IK_Foot.R`. Os losangos `Pole_Knee` orientam os joelhos.
3. O idle usa IK nos braços e nas pernas. Para FK, ajuste a propriedade `IK` da mão para 0. Gire `Clavicle`, `UpperArm`, `Forearm` e `Hand` de cada lado. A rotação longitudinal do punho distribui parte da torção pelo antebraço.
4. Para alcançar um ponto com a mão, selecione `IK_Hand.L` ou `IK_Hand.R`. Em **Bone Properties → Custom Properties**, ajuste `IK` para 1 e mova o controle. Ajuste o cotovelo com `Pole_Elbow`. A mesma propriedade nos pés permite desligar IK com 0. Troque na pose inicial ou alinhe os controles antes da troca. Não há alinhamento automático.
5. Use a coleção **Dedos** para as três falanges de cada dedo. Em **Detalhes**, o Capitão tem três cadeias de barba com dois ossos cada. As malhas originais unem partes dos dedos, roupas e adornos. Confira a silhueta em flexões grandes e ajuste os pesos conforme o gesto. Não há rig facial.

Para reexportar o ciclo, inclua a chave final duplicada (quadro 240 ou 180). Use o modo Scene do exportador glTF com amostragem dos ossos de deformação e um único clipe para a cena. Os controles IK e as restrições pertencem ao Blender.

## Reproduzir e validar

Na raiz do projeto, com Blender 5.3.1 no PATH, use os GLBs separados da [revisão anterior](https://github.com/gitdolucas/deep-sea/commit/c8fba8570bd341146e5270e9121b0b39da35eeca). O gerador usa os pontos anatômicos medidos nessa revisão. A saída em um diretório temporário preserva as animações que você criar nos arquivos editáveis.

```sh
crew=assets/enemies/versions/v2/crew
work=$(mktemp -d)
mkdir "$work/base"
for name in captain gunner; do
  git show "c8fba85:$crew/$name.glb" > "$work/base/$name.glb"
done
blender -b --factory-startup --python-exit-code 1 -P scripts/rig-crew.py -- "$work/base" "$work/rest"
blender -b --factory-startup --python-exit-code 1 -P scripts/animate-crew.py -- "$work/rest" "$work/export"
blender -b --factory-startup --python-exit-code 1 -P scripts/verify-crew-rig.py -- "$work/export"
```

Para testar os arquivos do repositório, passe `"$crew"` como último argumento do verificador. O verificador testa o ciclo e depois remove as ações apenas na memória para validar a pose de repouso e os controles.
