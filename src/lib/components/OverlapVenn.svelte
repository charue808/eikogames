<script lang="ts">
	/** Phone-sized Venn diagram: two overlapping circles with a "?" in the shared middle. */
	let { topic1, topic2, compact = false }: { topic1: string; topic2: string; compact?: boolean } =
		$props();
</script>

<div class="venn" class:compact role="img" aria-label="{topic1} and {topic2}: what belongs in both?">
	<div class="circle left"><span>{topic1}</span></div>
	<div class="circle right"><span>{topic2}</span></div>
	<div class="overlap">?</div>
</div>

<style>
	/* Circles are 60% of the width each, so the middle 20% is shared. */
	.venn {
		position: relative;
		width: 100%;
		max-width: 360px;
		margin: 0 auto;
		aspect-ratio: 5 / 3;
	}

	.venn.compact {
		max-width: 260px;
	}

	.circle {
		position: absolute;
		top: 0;
		width: 60%;
		aspect-ratio: 1;
		box-sizing: border-box;
		border-radius: 50%;
		display: flex;
		align-items: center;
		color: white;
		font-weight: 700;
		font-size: 1rem;
		line-height: 1.2;
		box-shadow: 0 6px 20px rgba(0, 0, 0, 0.12);
		overflow-wrap: anywhere;
	}

	.compact .circle {
		font-size: 0.85rem;
	}

	/* Text sits in the part of each circle that isn't shared. */
	.circle span {
		width: 58%;
		text-align: center;
	}

	.left {
		left: 0;
		justify-content: flex-start;
		padding-left: 6%;
		background: rgba(255, 107, 107, 0.85);
		animation: slideLeft 0.6s ease-out;
	}

	.right {
		right: 0;
		justify-content: flex-end;
		padding-right: 6%;
		background: rgba(76, 175, 255, 0.75);
		mix-blend-mode: multiply;
		animation: slideRight 0.6s ease-out;
	}

	.overlap {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		font-family: 'Righteous', cursive;
		font-size: 2.2rem;
		color: #2d1810;
		pointer-events: none;
	}

	.compact .overlap {
		font-size: 1.6rem;
	}

	@keyframes slideLeft {
		from {
			opacity: 0;
			transform: translateX(-20%);
		}
	}

	@keyframes slideRight {
		from {
			opacity: 0;
			transform: translateX(20%);
		}
	}
</style>
